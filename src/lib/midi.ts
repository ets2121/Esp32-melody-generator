import type { Track, CodeGenerationOptions, AdvancedCodeParts } from "@/lib/types";

// Heuristic to find the melody track
export function detectMelodyTrack(tracks: Track[]): number {
  if (tracks.length === 0) return -1;
  if (tracks.length === 1) return 0;

  let bestTrackIndex = -1;
  let maxScore = -1;

  tracks.forEach((track, index) => {
    // Rule out percussion channels (usually channel 9 in 0-based index)
    if (track.channel === 9) {
      return;
    }

    if (track.notes.length < 10) { // Must have a minimum number of notes
        return;
    }

    let minNote = 127;
    let maxNote = 0;
    track.notes.forEach(note => {
      if (note.midi < minNote) minNote = note.midi;
      if (note.midi > maxNote) maxNote = note.midi;
    });
    const range = maxNote - minNote;

    // Penalize very large ranges, as they are less likely to be a melody.
    if (range < 5 || range > 48) {
        return;
    }
    
    // A simple scoring system: more notes in a smaller range is better.
    const score = track.notes.length / (range + 1);

    if (score > maxScore) {
      maxScore = score;
      bestTrackIndex = index;
    }
  });

  // If no suitable track is found, default to the one with the most notes that isn't percussion.
  if (bestTrackIndex === -1) {
    let maxNotes = -1;
    let fallbackIndex = -1;
    tracks.forEach((track, index) => {
      if (track.channel !== 9 && track.notes.length > maxNotes) {
        maxNotes = track.notes.length;
        fallbackIndex = index;
      }
    });
    bestTrackIndex = fallbackIndex;
  }

  return bestTrackIndex === -1 ? 0 : bestTrackIndex; // Default to first track if all else fails
}

// Map MIDI note number to frequency in Hz
function midiNoteToFrequency(midiNote: number): number {
  return 440 * Math.pow(2, (midiNote - 69) / 12);
}

// Generate ESP32 code from a single track
export function generateEsp32Code(
  track: Track,
  pin: number,
  options: CodeGenerationOptions
): string {
  if (!track) {
    return "// No track selected to generate code.";
  }

  let code = `/*
 * MidiMelody - ESP32 Buzzer Code
 * Track: ${track.name || `Track ${track.channel}`}
 *
 * Upload this code to your ESP32 board.
 * Connect a passive buzzer to GPIO pin ${pin} and GND.
 */

#include "Arduino.h"

`;

  if (options.useVibrato) {
    code += `
// Vibrato settings
const float VIBRATO_DEPTH = 0.02; // 2% frequency variation
const float VIBRATO_SPEED = 10.0; // 10 Hz
`;
  }
  
  if (options.fadeEffect !== 'none') {
    code += `
// Fade settings
const int FADE_STEPS = ${options.fadeSteps};
const int MIN_DUTY_TO_STOP = ${options.minDutyCycle};
`;
  }


  code += `
// --- Track: ${track.name || `Track ${track.channel}`} on Pin ${pin} ---
const int BUZZER_PIN = ${pin};
const int LEDC_CHANNEL = 0;
const int MAX_DUTY_CYCLE = ${options.maxDutyCycle};

struct NoteDef {
  int freq;
  int duration;
  ${options.useDynamics ? 'int velocity;' : ''}
};

`;

  if (!track.notes || track.notes.length === 0) {
      code += `const NoteDef melody[] = {};\n`;
      code += `const int numNotes = 0;\n`;
  } else {
    // Create a continuous sequence of notes and pauses.
    // Sort notes by time to process them in order.
    const sortedNotes = [...track.notes].sort((a, b) => a.time - b.time);
    
    let codeNotes: string[] = [];
    let lastTime = 0;
    const tempoMultiplier = 1.0 / (options.tempoMultiplier || 1.0);

    for (const note of sortedNotes) {
        const pauseDuration = Math.round((note.time - lastTime) * 1000 * tempoMultiplier);
        if (pauseDuration > 10) {
            codeNotes.push(`  {0, ${pauseDuration}${options.useDynamics ? ", 0" : ""}}, // pause`);
        }

        const noteDuration = Math.round(note.duration * 1000 * tempoMultiplier);
        const frequency = Math.round(midiNoteToFrequency(note.midi));
        const velocity = Math.round(note.velocity * 127);
        
        let noteString = `  {${frequency}, ${noteDuration}`;
        if (options.useDynamics) {
            noteString += `, ${velocity}`;
        }
        noteString += `}, // ${note.name}`;
        codeNotes.push(noteString);

        lastTime = note.time + note.duration;
    }
    
    code += `const NoteDef melody[] = {\n${codeNotes.join('\n')}\n};\n`;
    code += `const int numNotes = sizeof(melody) / sizeof(melody[0]);\n`;
  }


  code += `
void setup() {
  Serial.begin(115200);
  ledcSetup(LEDC_CHANNEL, 5000, 8); // Channel 0, 5kHz, 8-bit resolution
  ledcAttachPin(BUZZER_PIN, LEDC_CHANNEL);
  Serial.println("MidiMelody player started!");
}

void loop() {
  for (int i = 0; i < numNotes; i++) {
    playNote(melody[i].freq, melody[i].duration${options.useDynamics ? ', melody[i].velocity' : ''});
  }
  Serial.println("Melody finished. Restarting in 5 seconds.");
  delay(5000); // Wait 5 seconds before repeating
}
`;

 let playNoteFunction = `
void playNote(int freq, int duration${options.useDynamics ? ', int velocity' : ''}) {
  if (duration <= 0) return;

  if (freq > 0) {
`;

  if (options.useDynamics) {
    playNoteFunction += '    int dutyCycle = map(velocity, 0, 127, 30, MAX_DUTY_CYCLE);\n';
  } else {
    playNoteFunction += '    int dutyCycle = MAX_DUTY_CYCLE;\n';
  }

  if (options.useVibrato) {
    playNoteFunction += `
    unsigned long noteStartTime = millis();
    ledcWriteTone(LEDC_CHANNEL, freq);
    while (millis() - noteStartTime < duration) {
      float vibrato = 1.0 + VIBRATO_DEPTH * sin(2 * PI * VIBRATO_SPEED * (millis() - noteStartTime) / 1000.0);
      ledcWriteTone(LEDC_CHANNEL, freq * vibrato);
      ledcWrite(LEDC_CHANNEL, dutyCycle);
      delay(1); // Small delay to allow for vibrato effect
    }
`;
  } else if (options.fadeEffect !== 'none') {
    const fadeIn = options.fadeEffect === 'in' || options.fadeEffect === 'both';
    const fadeOut = options.fadeEffect === 'out' || options.fadeEffect === 'both';
    const fadeDuration = options.fadeDuration > 0 ? options.fadeDuration : 1;

    playNoteFunction += `
    ledcWriteTone(LEDC_CHANNEL, freq);
    int fadeTime = ${fadeDuration};
    if (fadeTime * (${(fadeIn && fadeOut) ? 2 : 1}) > duration) {
      fadeTime = duration / ${(fadeIn && fadeOut) ? 2 : 1}; // Prevent fade from being longer than the note
    }
`;

    if (fadeIn) {
        playNoteFunction += `
    // Fade In
    int delayPerStepIn = fadeTime > 0 ? fadeTime / FADE_STEPS : 0;
    for (int i = 0; i <= FADE_STEPS; i++) {
      int dc = map(i, 0, FADE_STEPS, 0, dutyCycle);
      ledcWrite(LEDC_CHANNEL, dc);
      if (delayPerStepIn > 0) delay(delayPerStepIn);
    }
`;
    }

    playNoteFunction += `    ledcWrite(LEDC_CHANNEL, dutyCycle);\n`;

    let remainingDurationCalc = `duration`;
    if(fadeIn) remainingDurationCalc += ` - fadeTime`;
    if(fadeOut) remainingDurationCalc += ` - fadeTime`;

    playNoteFunction += `
    int remainingDuration = ${remainingDurationCalc};
    if (remainingDuration > 0) {
      delay(remainingDuration);
    }
`;
    
    if (fadeOut) {
      playNoteFunction += `
    // Fade Out
    int delayPerStepOut = fadeTime > 0 ? fadeTime / FADE_STEPS : 0;
    for (int i = FADE_STEPS; i >= 0; i--) {
      int dc = map(i, 0, FADE_STEPS, 0, dutyCycle);
      if (dc < MIN_DUTY_TO_STOP) {  
        ledcWriteTone(LEDC_CHANNEL, 0);
        ledcWrite(LEDC_CHANNEL, 0);
        break;
      }
      ledcWrite(LEDC_CHANNEL, dc);
      if (delayPerStepOut > 0) delay(delayPerStepOut);
    }
`;
    }

  } else {
    playNoteFunction += `
    ledcWriteTone(LEDC_CHANNEL, freq);
    ledcWrite(LEDC_CHANNEL, dutyCycle);
    delay(duration);
`;
  }

  playNoteFunction += `
  } else {
    ledcWriteTone(LEDC_CHANNEL, 0); // Silence for a pause
    delay(duration);
  }
  ledcWriteTone(LEDC_CHANNEL, 0); // Stop tone after duration
}
`;
  code += playNoteFunction;

  return code;
}

// Generate advanced ESP32 code where options are variables
export function generateAdvancedEsp32Code(
  track: Track,
  pin: number,
  options: CodeGenerationOptions
): string {
    return generateAdvancedEsp32CodeWithHeader(track, pin, options).fullIno;
}


// Generate advanced ESP32 code with header file separation
export function generateAdvancedEsp32CodeWithHeader(
  track: Track,
  pin: number,
  options: CodeGenerationOptions
): AdvancedCodeParts {
  if (!track) {
    const placeholder = "// No track selected to generate code.";
    return {
        fullIno: placeholder,
        mainIno: placeholder,
        headerFile: placeholder,
        melodyArray: placeholder,
    };
  }

  const fadeEffectMap = {
    'none': 0,
    'in': 1,
    'out': 2,
    'both': 3
  };

  const configBlock = `// =================== CONFIGURATION ===================
// --- General Settings ---
const int BUZZER_PIN = ${pin};
const float TEMPO_MULTIPLIER = ${options.tempoMultiplier.toFixed(2)}f; // 0.5 = half speed, 1.0 = normal, 2.0 = double speed
const int MAX_DUTY_CYCLE = ${options.maxDutyCycle};         // 0-255, sets the max volume. 128 is a good default.
const bool USE_DYNAMICS = ${options.useDynamics.toString()};           // true = use note velocity, false = fixed volume

// --- Vibrato Settings ---
const bool USE_VIBRATO = ${options.useVibrato.toString()};
const float VIBRATO_DEPTH = 0.02; // How much the pitch varies (e.g., 0.02 for 2%)
const float VIBRATO_SPEED = 10.0; // How fast the pitch varies (in Hz)

// --- Fade Effect Settings ---
// 0=None, 1=Fade In, 2=Fade Out, 3=Both
const int FADE_EFFECT = ${fadeEffectMap[options.fadeEffect]};
const int FADE_DURATION_MS = ${options.fadeDuration}; // Duration of the fade in milliseconds
const int FADE_STEPS = ${options.fadeSteps};           // Number of steps for the fade gradient
const int MIN_DUTY_TO_STOP = ${options.minDutyCycle};  // At what duty cycle the fade-out should stop the tone
// =====================================================`;

  const playNoteFunction = `void playNote(NoteDef note) {
  int duration = note.duration / TEMPO_MULTIPLIER;
  if (duration <= 0) return;

  if (note.freq > 0) {
    int dutyCycle;
    if (USE_DYNAMICS) {
      dutyCycle = map(note.velocity, 0, 127, 30, MAX_DUTY_CYCLE);
    } else {
      dutyCycle = MAX_DUTY_CYCLE;
    }

    if (USE_VIBRATO) {
      unsigned long noteStartTime = millis();
      ledcWriteTone(LEDC_CHANNEL, note.freq);
      while (millis() - noteStartTime < duration) {
        float vibrato = 1.0 + VIBRATO_DEPTH * sin(2 * PI * VIBRATO_SPEED * (millis() - noteStartTime) / 1000.0);
        ledcWriteTone(LEDC_CHANNEL, note.freq * vibrato);
        ledcWrite(LEDC_CHANNEL, dutyCycle);
        delay(1);
      }
    } else if (FADE_EFFECT != 0) {
      ledcWriteTone(LEDC_CHANNEL, note.freq);
      bool fadeIn = (FADE_EFFECT == 1 || FADE_EFFECT == 3);
      bool fadeOut = (FADE_EFFECT == 2 || FADE_EFFECT == 3);
      int fadeTime = FADE_DURATION_MS;

      if (fadeTime * (fadeIn && fadeOut ? 2 : 1) > duration) {
        fadeTime = duration / (fadeIn && fadeOut ? 2 : 1);
      }

      if (fadeIn) {
        int delayPerStepIn = fadeTime > 0 ? fadeTime / FADE_STEPS : 0;
        for (int i = 0; i <= FADE_STEPS; i++) {
          int dc = map(i, 0, FADE_STEPS, 0, dutyCycle);
          ledcWrite(LEDC_CHANNEL, dc);
          if (delayPerStepIn > 0) delay(delayPerStepIn);
        }
      }

      ledcWrite(LEDC_CHANNEL, dutyCycle);
      int remainingDuration = duration - (fadeIn ? fadeTime : 0) - (fadeOut ? fadeTime : 0);
      if (remainingDuration > 0) {
        delay(remainingDuration);
      }

      if (fadeOut) {
        int delayPerStepOut = fadeTime > 0 ? fadeTime / FADE_STEPS : 0;
        for (int i = FADE_STEPS; i >= 0; i--) {
          int dc = map(i, 0, FADE_STEPS, 0, dutyCycle);
          if (dc < MIN_DUTY_TO_STOP) {
            ledcWriteTone(LEDC_CHANNEL, 0);
            ledcWrite(LEDC_CHANNEL, 0);
            break;
          }
          ledcWrite(LEDC_CHANNEL, dc);
          if (delayPerStepOut > 0) delay(delayPerStepOut);
        }
      }
    } else {
      ledcWriteTone(LEDC_CHANNEL, note.freq);
      ledcWrite(LEDC_CHANNEL, dutyCycle);
      delay(duration);
    }
  } else {
    // It's a pause
    ledcWriteTone(LEDC_CHANNEL, 0);
    delay(duration);
  }
  // Stop the tone after the note is done.
  ledcWriteTone(LEDC_CHANNEL, 0);
}`;

  let melodyArrayString = "";
  let numNotesString = "";
  
  const noteDefStruct = `struct NoteDef {
  int freq;
  int duration;
  int velocity;
};`;


  if (!track.notes || track.notes.length === 0) {
      melodyArrayString = `const NoteDef melody[] = {};`;
      numNotesString = `const int numNotes = 0;`;
  } else {
    const sortedNotes = [...track.notes].sort((a, b) => a.time - b.time);
    
    let codeNotes: string[] = [];
    let lastTime = 0;

    for (const note of sortedNotes) {
        const pauseDuration = Math.round((note.time - lastTime) * 1000);
        if (pauseDuration > 10) {
            codeNotes.push(`  {0, ${pauseDuration}, 0}, // pause`);
        }

        const noteDuration = Math.round(note.duration * 1000);
        const frequency = Math.round(midiNoteToFrequency(note.midi));
        const velocity = Math.round(note.velocity * 127);
        
        let noteString = `  {${frequency}, ${noteDuration}, ${velocity}}, // ${note.name}`;
        codeNotes.push(noteString);

        lastTime = note.time + note.duration;
    }
    
    melodyArrayString = `const NoteDef melody[] = {\n${codeNotes.join('\n')}\n};`;
    numNotesString = `const int numNotes = sizeof(melody) / sizeof(melody[0]);`;
  }

  const commonStructure = `
const int LEDC_CHANNEL = 0;

void playNote(NoteDef note);

void setup() {
  Serial.begin(115200);
  ledcSetup(LEDC_CHANNEL, 5000, 8);
  ledcAttachPin(BUZZER_PIN, LEDC_CHANNEL);
  Serial.println("MidiMelody Advanced Player Started!");
}

void loop() {
  for (int i = 0; i < numNotes; i++) {
    playNote(melody[i]);
  }
  Serial.println("Melody finished. Restarting in 5 seconds.");
  delay(5000);
}
`;

  const fullIno = `/*
 * MidiMelody - Advanced ESP32 Buzzer Code (Full Sketch)
 * Track: ${track.name || `Track ${track.channel}`}
 */

#include "Arduino.h"

${configBlock}

const int LEDC_CHANNEL = 0;

${noteDefStruct}

void playNote(NoteDef note);

void setup() {
  Serial.begin(115200);
  ledcSetup(LEDC_CHANNEL, 5000, 8);
  ledcAttachPin(BUZZER_PIN, LEDC_CHANNEL);
  Serial.println("MidiMelody Advanced Player Started!");
}

void loop() {
  for (int i = 0; i < numNotes; i++) {
    playNote(melody[i]);
  }
  Serial.println("Melody finished. Restarting in 5 seconds.");
  delay(5000);
}

${melodyArrayString}
${numNotesString}

${playNoteFunction}
`;

  const mainIno = `/*
 * MidiMelody - Advanced ESP32 Buzzer Code (Main Sketch)
 * Track: ${track.name || `Track ${track.channel}`}
 *
 * This sketch requires the "melody.h" file to be in the same directory.
 */

#include "Arduino.h"
#include "melody.h"

${configBlock}
${commonStructure}
${playNoteFunction}
`;
  
  const headerFile = `/*
 * MidiMelody - Melody Header File
 * Track: ${track.name || `Track ${track.channel}`}
 */

#ifndef MELODY_H
#define MELODY_H

#if ARDUINO >= 100
  #include "Arduino.h"
#else
  #include "WProgram.h"
#endif

${noteDefStruct}

${melodyArrayString}
${numNotesString}

#endif // MELODY_H
`;

  return {
    fullIno,
    mainIno,
    headerFile,
    melodyArray: `${melodyArrayString}\n${numNotesString}`
  };
}
