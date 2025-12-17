

import type { Track, CodeGenerationOptions, AdvancedCodeParts, DuetCodeParts, Note } from "@/lib/types";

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

function preProcessTrackForLedBeat(track: Track): Note[] {
    const sortedNotes = [...track.notes].sort((a, b) => a.time - b.time);
    if (sortedNotes.length === 0) return [];

    let currentBeat = 128; // Start in the middle of the 8-bit range
    let lastMidiNote = sortedNotes[0].midi;

    return sortedNotes.map(note => {
        const midiDiff = note.midi - lastMidiNote;
        
        // Adjust beat based on interval. Larger jumps have a bigger effect.
        if (Math.abs(midiDiff) > 12) {
             currentBeat += Math.sign(midiDiff) * 20; // Big jump
        } else if (Math.abs(midiDiff) > 5) {
             currentBeat += Math.sign(midiDiff) * 10; // Medium jump
        } else {
             currentBeat += midiDiff * 2; // small step
        }

        // Clamp the value to the 8-bit range [0, 255]
        currentBeat = Math.max(0, Math.min(255, currentBeat));
        
        lastMidiNote = note.midi;
        
        return {
            ...note,
            ledBeat: currentBeat
        };
    });
}


function getMelodyArrayAsString(track: Track, tempoMultiplier: number): string {
    const processedNotes = preProcessTrackForLedBeat(track);
    const codeNotes: string[] = [];
    let lastTime = 0;
    const effectiveTempoMultiplier = 1.0 / (tempoMultiplier || 1.0);

    for (const note of processedNotes) {
        const pauseDuration = Math.round((note.time - lastTime) * 1000 * effectiveTempoMultiplier);
        if (pauseDuration > 10) {
            codeNotes.push(`  {0, ${pauseDuration}, 0, 0}`);
        }

        const noteDuration = Math.round(note.duration * 1000 * effectiveTempoMultiplier);
        const frequency = Math.round(midiNoteToFrequency(note.midi));
        const velocity = Math.round(note.velocity * 127);
        
        let noteString = `  {${frequency}, ${noteDuration}, ${velocity}, ${note.ledBeat}}`;
        codeNotes.push(noteString);

        lastTime = note.time + note.duration;
    }
    return `{\n${codeNotes.join(',\n')}\n};`;
}


// Generate ESP32 code from a single track
export function generateEsp32Code(
  track: Track,
  pin: number,
  options: CodeGenerationOptions,
  songTitle?: string | null
): string {
  if (!track) {
    return "// No track selected to generate code.";
  }

  let code = `/*
 * MidiMelody - ESP32 Buzzer Code
 * Song: ${songTitle || 'Untitled'}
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
  options: CodeGenerationOptions,
  songTitle?: string | null
): string {
    return generateAdvancedEsp32CodeWithHeader(track, pin, options, songTitle).fullIno;
}


// Generate advanced ESP32 code with header file separation
export function generateAdvancedEsp32CodeWithHeader(
  track: Track,
  pin: number,
  options: CodeGenerationOptions,
  songTitle?: string | null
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
int BUZZER_PIN = ${pin};
float TEMPO_MULTIPLIER = ${options.tempoMultiplier.toFixed(2)}f; // 0.5 = half speed, 1.0 = normal, 2.0 = double speed
int MAX_DUTY_CYCLE = ${options.maxDutyCycle};         // 0-255, sets the max volume. 128 is a good default.
bool USE_DYNAMICS = ${options.useDynamics.toString()};           // true = use note velocity, false = fixed volume

// --- Vibrato Settings ---
bool USE_VIBRATO = ${options.useVibrato.toString()};
const float VIBRATO_DEPTH = 0.02; // How much the pitch varies (e.g., 0.02 for 2%)
const float VIBRATO_SPEED = 10.0; // How fast the pitch varies (in Hz)

// --- Fade Effect Settings ---
// 0=None, 1=Fade In, 2=Fade Out, 3=Both
int FADE_EFFECT = ${fadeEffectMap[options.fadeEffect]};
int FADE_DURATION_MS = ${options.fadeDuration}; // Duration of the fade in milliseconds
int FADE_STEPS = ${options.fadeSteps};           // Number of steps for the fade gradient
int MIN_DUTY_TO_STOP = ${options.minDutyCycle};  // At what duty cycle the fade-out should stop the tone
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
 * Song: ${songTitle || 'Untitled'}
 * Track: ${track.name || `Track ${track.channel}`}
 */

#include "Arduino.h"

${configBlock}

const int LEDC_CHANNEL = 0;

${noteDefStruct}

${melodyArrayString}
${numNotesString}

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

${playNoteFunction}
`;

  const mainIno = `/*
 * MidiMelody - Advanced ESP32 Buzzer Code (Main Sketch)
 * Song: ${songTitle || 'Untitled'}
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
 * Song: ${songTitle || 'Untitled'}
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


export function generateEsp32DuetCode(
  tracks: [Track, Track],
  options: [CodeGenerationOptions, CodeGenerationOptions],
  songTitle?: string | null
): DuetCodeParts {
    const [track1, track2] = tracks;
    const [options1, options2] = options;

    if (!track1 || !track2) {
        const placeholder = "// Select two tracks to generate duet code.";
        return {
            fullIno: placeholder,
            mainIno: placeholder,
            headerFile: placeholder,
            melody1Array: placeholder,
            melody2Array: placeholder
        };
    }

    const tempo1 = 1.0 / (options1.tempoMultiplier || 1.0);
    const tempo2 = 1.0 / (options2.tempoMultiplier || 1.0);

    const melody1ArrayString = `const NoteDef melody1[] = ${getMelodyArrayAsString(track1, tempo1)}`;
    const melody2ArrayString = `const NoteDef melody2[] = ${getMelodyArrayAsString(track2, tempo2)}`;
    const numNotes1String = `const int numNotes1 = sizeof(melody1) / sizeof(melody1[0]);`;
    const numNotes2String = `const int numNotes2 = sizeof(melody2) / sizeof(melody2[0]);`;

    const headerFile = `/*
 * MidiMelody - Duet Melody Header File
 * Song: ${songTitle || 'Untitled'}
 * Track 1: ${track1.name || `Track ${track1.channel}`}
 * Track 2: ${track2.name || `Track ${track2.channel}`}
 */

#ifndef MELODY_H
#define MELODY_H

#if ARDUINO >= 100
  #include "Arduino.h"
#else
  #include "WProgram.h"
#endif

// --- Note & Player Definitions ---
struct NoteDef {
  int freq;
  int duration;
  int velocity;
  int ledBeat;
};

// Player State Machine
struct Player {
  const int buzzerPin;
  const int ledPin;
  const int buzzerLedcChannel;
  const int ledLedcChannel;
  const int maxDutyCycle;
  const bool useDynamics;
  const int ledMinFreq;
  const int ledMaxFreq;
  const int ledMinBrightness;
  const int ledMaxBrightness;

  const NoteDef* melody;
  const int numNotes;

  int currentNoteIndex;
  unsigned long noteStartTime;
  bool isFinished;
};


// Melody for Player 1
${melody1ArrayString}
${numNotes1String}

// Melody for Player 2
${melody2ArrayString}
${numNotes2String}

#endif // MELODY_H
`;

    const mainIno = `/*
 * MidiMelody - Non-Blocking Duet Player with Dynamic LEDs
 * Song: ${songTitle || 'Untitled'}
 *
 * This sketch plays two melodies simultaneously on two different buzzers
 * and controls two LEDs whose brightness corresponds to the note frequency.
 * It uses a non-blocking approach with millis().
 *
 * It requires the "melody.h" file in the same directory.
 */
#include "Arduino.h"
#include "melody.h"

// Forward declarations
void updatePlayer(Player& player);
void resetPlayers();

// =================== PLAYER 1 CONFIG ===================
const int BUZZER_PIN_1 = ${options1.gpioPin};
const int LED_PIN_1 = ${options1.ledPin};
const int LEDC_CHANNEL_1_BUZZER = 2;
const int LEDC_CHANNEL_1_LED = 4;
const int MAX_DUTY_CYCLE_1 = ${options1.maxDutyCycle};
const bool USE_DYNAMICS_1 = ${options1.useDynamics};
const int LED_MIN_FREQ_1 = ${options1.ledMinFreq};
const int LED_MAX_FREQ_1 = ${options1.ledMaxFreq};
const int LED_MIN_BRIGHTNESS_1 = ${options1.ledMinBrightness};
const int LED_MAX_BRIGHTNESS_1 = ${options1.ledMaxBrightness};


// =================== PLAYER 2 CONFIG ===================
const int BUZZER_PIN_2 = ${options2.gpioPin};
const int LED_PIN_2 = ${options2.ledPin};
const int LEDC_CHANNEL_2_BUZZER = 9;
const int LEDC_CHANNEL_2_LED = 5;
const int MAX_DUTY_CYCLE_2 = ${options2.maxDutyCycle};
const bool USE_DYNAMICS_2 = ${options2.useDynamics};
const int LED_MIN_FREQ_2 = ${options2.ledMinFreq};
const int LED_MAX_FREQ_2 = ${options2.ledMaxFreq};
const int LED_MIN_BRIGHTNESS_2 = ${options2.ledMinBrightness};
const int LED_MAX_BRIGHTNESS_2 = ${options2.ledMaxBrightness};


Player player1 = {
  BUZZER_PIN_1, LED_PIN_1, LEDC_CHANNEL_1_BUZZER, LEDC_CHANNEL_1_LED, MAX_DUTY_CYCLE_1, USE_DYNAMICS_1,
  LED_MIN_FREQ_1, LED_MAX_FREQ_1, LED_MIN_BRIGHTNESS_1, LED_MAX_BRIGHTNESS_1,
  melody1, numNotes1, 0, 0, false
};

Player player2 = {
  BUZZER_PIN_2, LED_PIN_2, LEDC_CHANNEL_2_BUZZER, LEDC_CHANNEL_2_LED, MAX_DUTY_CYCLE_2, USE_DYNAMICS_2,
  LED_MIN_FREQ_2, LED_MAX_FREQ_2, LED_MIN_BRIGHTNESS_2, LED_MAX_BRIGHTNESS_2,
  melody2, numNotes2, 0, 0, false
};


void setup() {
  Serial.begin(115200);

  // Setup Player 1
  ledcSetup(player1.buzzerLedcChannel, 5000, 8); // Buzzer
  ledcAttachPin(player1.buzzerPin, player1.buzzerLedcChannel);
  ledcSetup(player1.ledLedcChannel, 5000, 8); // LED, 8-bit resolution
  ledcAttachPin(player1.ledPin, player1.ledLedcChannel);

  // Setup Player 2
  ledcSetup(player2.buzzerLedcChannel, 5000, 8); // Buzzer
  ledcAttachPin(player2.buzzerPin, player2.buzzerLedcChannel);
  ledcSetup(player2.ledLedcChannel, 5000, 8); // LED, 8-bit resolution
  ledcAttachPin(player2.ledPin, player2.ledLedcChannel);


  Serial.println("MidiMelody Duet Player Started!");
  resetPlayers();
}

void loop() {
  updatePlayer(player1);
  updatePlayer(player2);

  // If both players have finished their melodies, wait and then reset them
  if (player1.isFinished && player2.isFinished) {
    Serial.println("Both melodies finished. Restarting in 3 seconds.");
    delay(3000);
    resetPlayers();
  }
}

void resetPlayers() {
  player1.currentNoteIndex = -1; // Start at -1, so it increments to 0 on first play
  player1.isFinished = (player1.numNotes == 0);
  player1.noteStartTime = millis();

  player2.currentNoteIndex = -1; // Start at -1
  player2.isFinished = (player2.numNotes == 0);
  player2.noteStartTime = millis();
  
  // Immediately "finish" the initial delay of 0ms to kick things off
  updatePlayer(player1);
  updatePlayer(player2);
}

void updatePlayer(Player& player) {
    if (player.isFinished) {
        return;
    }

    unsigned long currentTime = millis();

    // Check if current note's duration has passed
    if (player.currentNoteIndex < 0 || (currentTime - player.noteStartTime) >= player.melody[player.currentNoteIndex].duration) {
        
        // Turn off the LED for the previous note
        if (player.currentNoteIndex >= 0) {
           ledcWrite(player.ledLedcChannel, 0);
        }
        delay(1); // Brief pause to make the flicker noticeable

        // Advance to the next note
        player.currentNoteIndex++;

        if (player.currentNoteIndex >= player.numNotes) {
            player.isFinished = true;
            ledcWriteTone(player.buzzerLedcChannel, 0); // Turn off buzzer
            ledcWrite(player.ledLedcChannel, 0);      // Ensure LED is off
            return;
        }

        player.noteStartTime = currentTime;
        NoteDef currentNote = player.melody[player.currentNoteIndex];
        
        if (currentNote.freq > 0) {
            // Play buzzer
            int buzzerDutyCycle = player.useDynamics ? map(currentNote.velocity, 0, 127, 30, player.maxDutyCycle) : player.maxDutyCycle;
            ledcWriteTone(player.buzzerLedcChannel, currentNote.freq);
            ledcWrite(player.buzzerLedcChannel, buzzerDutyCycle);
            
            // Turn on LED for the new note
            ledcWrite(player.ledLedcChannel, currentNote.ledBeat);
        } else {
            // It's a pause, turn everything off for this player
            ledcWriteTone(player.buzzerLedcChannel, 0);
            ledcWrite(player.ledLedcChannel, 0);
        }
    }
}
`;

    const fullIno = `/*
 * MidiMelody - Non-Blocking Duet Player (Full Sketch)
 * Song: ${songTitle || 'Untitled'}
 */
#include "Arduino.h"

${headerFile.substring(headerFile.indexOf("struct NoteDef"))}

${mainIno.substring(mainIno.indexOf("// Forward declarations"))}
`;


    return {
        fullIno,
        mainIno,
        headerFile,
        melody1Array: `${melody1ArrayString}\n${numNotes1String}`,
        melody2Array: `${melody2ArrayString}\n${numNotes2String}`
    };
}


export function generateEsp32WebCode(
  track: Track,
  pin: number,
  options: CodeGenerationOptions,
  songTitle?: string | null
): string {
  if (!track || !options.wifiSsid) {
    return "// Select a track and provide Wi-Fi credentials to generate code.";
  }

  const { notes, lastTime } = generateMelodyArray(track, options.useDynamics, options.tempoMultiplier);

  return `
/*
 * MidiMelody - Web Configurator
 * Song: ${songTitle || 'Untitled'}
 * Track: ${track.name || `Track ${track.channel}`}
 * 
 * Connect your ESP32 to your Wi-Fi network and control melody playback
 * from a web browser on any device on the same network.
 * 
 * 1. Upload this code to your ESP32.
 * 2. Open the Arduino IDE Serial Monitor at 115200 baud.
 * 3. After it connects to Wi-Fi, it will print an IP address.
 * 4. Open that IP address in your web browser.
 */

#include <WiFi.h>
#include <AsyncTCP.h>
#include <ESPAsyncWebServer.h>

// ========== CONFIGURATION ==========
const char* ssid = "${options.wifiSsid}";
const char* password = "${options.wifiPassword || ''}";

int BUZZER_PIN = ${pin};
float TEMPO_MULTIPLIER = ${options.tempoMultiplier.toFixed(2)}f;
int MAX_DUTY_CYCLE = ${options.maxDutyCycle};
bool USE_DYNAMICS = ${options.useDynamics.toString()};
bool USE_VIBRATO = ${options.useVibrato.toString()};
int FADE_EFFECT = ${options.fadeEffect === 'in' ? 1 : options.fadeEffect === 'out' ? 2 : options.fadeEffect === 'both' ? 3 : 0};
int FADE_DURATION_MS = ${options.fadeDuration};
int FADE_STEPS = ${options.fadeSteps};
int MIN_DUTY_TO_STOP = ${options.minDutyCycle};
// ===================================


// --- Global State ---
const int LEDC_CHANNEL = 0;
AsyncWebServer server(80);
AsyncWebSocket ws("/ws");

struct NoteDef {
  int freq;
  int duration;
  int velocity;
};

const NoteDef melody[] = {
${notes.join(',\n')}
};
const int numNotes = sizeof(melody) / sizeof(melody[0]);

TaskHandle_t melodyTaskHandle = NULL;
volatile bool isPlaying = false;

// --- Web Page ---
const char index_html[] PROGMEM = R"rawliteral(
<!DOCTYPE html>
<html>
<head>
    <title>ESP32 Melody Controller</title>
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <style>
        body { font-family: Arial, sans-serif; background: #121212; color: #e0e0e0; display: flex; justify-content: center; align-items: center; min-height: 100vh; margin: 0; }
        .container { background: #1e1e1e; padding: 2rem; border-radius: 10px; box-shadow: 0 0 20px rgba(0,0,0,0.5); text-align: center; max-width: 400px; width: 90%; }
        h1 { color: #bb86fc; }
        button { background: #03dac6; color: #000; border: none; padding: 1rem 2rem; font-size: 1.2rem; border-radius: 5px; cursor: pointer; transition: background 0.3s; margin-top: 1rem; }
        button:hover { background: #018786; }
        button:disabled { background: #333; color: #888; cursor: not-allowed; }
        .status { margin-top: 1.5rem; font-size: 1.1rem; }
    </style>
</head>
<body>
    <div class="container">
        <h1>Melody Controller</h1>
        <button id="playStopBtn">Play Melody</button>
        <div class="status">Status: <span id="statusText">Idle</span></div>
    </div>
    <script>
        const ws = new WebSocket(\`ws://\${window.location.hostname}/ws\`);
        const playStopBtn = document.getElementById('playStopBtn');
        const statusText = document.getElementById('statusText');

        ws.onopen = () => console.log('WebSocket connected');
        ws.onclose = () => {
            console.log('WebSocket disconnected');
            playStopBtn.disabled = true;
            statusText.textContent = 'Disconnected';
        };
        ws.onmessage = (event) => {
            const data = JSON.parse(event.data);
            if (data.type === 'status') {
                updateUI(data.isPlaying);
            }
        };

        function updateUI(isPlaying) {
            if (isPlaying) {
                playStopBtn.textContent = 'Stop Melody';
                statusText.textContent = 'Playing...';
            } else {
                playStopBtn.textContent = 'Play Melody';
                statusText.textContent = 'Idle';
            }
        }

        playStopBtn.addEventListener('click', () => {
            const isPlaying = playStopBtn.textContent.includes('Stop');
            ws.send(JSON.stringify({ command: isPlaying ? 'stop' : 'play' }));
        });
    </script>
</body>
</html>
)rawliteral";


// --- Functions ---
void playMelodyTask(void* pvParameters);
void handleWebSocketMessage(void* arg, uint8_t* data, size_t len);
void onEvent(AsyncWebSocket* server, AsyncWebSocketClient* client, AwsEventType type, void* arg, uint8_t* data, size_t len);

void setup() {
  Serial.begin(115200);
  ledcSetup(LEDC_CHANNEL, 5000, 8);
  ledcAttachPin(BUZZER_PIN, LEDC_CHANNEL);

  WiFi.begin(ssid, password);
  Serial.print("Connecting to Wi-Fi");
  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
  }
  Serial.println("\nConnected!");
  Serial.print("IP Address: ");
  Serial.println(WiFi.localIP());

  ws.onEvent(onEvent);
  server.addHandler(&ws);

  server.on("/", HTTP_GET, [](AsyncWebServerRequest* request) {
    request->send_P(200, "text/html", index_html);
  });

  server.begin();
}

void loop() {
  ws.cleanupClients();
}


void onEvent(AsyncWebSocket* server, AsyncWebSocketClient* client, AwsEventType type, void* arg, uint8_t* data, size_t len) {
  switch (type) {
    case WS_EVT_CONNECT:
      Serial.printf("WebSocket client #%u connected from %s\\n", client->id(), client->remoteIP().toString().c_str());
      client->text(String("{\\"type\\":\\"status\\",\\"isPlaying\\":") + (isPlaying ? "true" : "false") + "}");
      break;
    case WS_EVT_DISCONNECT:
      Serial.printf("WebSocket client #%u disconnected\\n", client->id());
      break;
    case WS_EVT_DATA:
      handleWebSocketMessage(arg, data, len);
      break;
    case WS_EVT_PONG:
    case WS_EVT_ERROR:
      break;
  }
}

void handleWebSocketMessage(void* arg, uint8_t* data, size_t len) {
  AwsFrameInfo* info = (AwsFrameInfo*)arg;
  if (info->final && info->index == 0 && info->len == len && info->opcode == WS_TEXT) {
    data[len] = 0;
    String message = (char*)data;
    if (strcmp((char*)data, "{\\"command\\":\\"play\\"}") == 0) {
      if (!isPlaying) {
        isPlaying = true;
        xTaskCreate(playMelodyTask, "MelodyTask", 10000, NULL, 1, &melodyTaskHandle);
        ws.textAll(String("{\\"type\\":\\"status\\",\\"isPlaying\\":true}"));
      }
    } else if (strcmp((char*)data, "{\\"command\\":\\"stop\\"}") == 0) {
      if (isPlaying) {
        vTaskDelete(melodyTaskHandle);
        ledcWriteTone(LEDC_CHANNEL, 0);
        isPlaying = false;
        ws.textAll(String("{\\"type\\":\\"status\\",\\"isPlaying\\":false}"));
      }
    }
  }
}

void playNote(int freq, int duration, int velocity) {
    if (duration <= 0) return;
    if (freq > 0) {
        int dutyCycle = USE_DYNAMICS ? map(velocity, 0, 127, 30, MAX_DUTY_CYCLE) : MAX_DUTY_CYCLE;
        ledcWriteTone(LEDC_CHANNEL, freq);
        ledcWrite(LEDC_CHANNEL, dutyCycle);
    } else {
        ledcWriteTone(LEDC_CHANNEL, 0);
    }
    vTaskDelay(pdMS_TO_TICKS(duration));
    ledcWriteTone(LEDC_CHANNEL, 0);
}

void playMelodyTask(void* pvParameters) {
  for (int i = 0; i < numNotes; i++) {
    playNote(melody[i].freq, melody[i].duration / TEMPO_MULTIPLIER, melody[i].velocity);
  }
  isPlaying = false;
  ws.textAll(String("{\\"type\\":\\"status\\",\\"isPlaying\\":false}"));
  vTaskDelete(NULL); // Delete self
}
  `;
}

function generateMelodyArray(track: Track, useDynamics: boolean, tempoMultiplier: number | undefined) {
    const sortedNotes = [...track.notes].sort((a, b) => a.time - b.time);
    
    let notes: string[] = [];
    let lastTime = 0;
    const effectiveTempoMultiplier = 1.0 / (tempoMultiplier || 1.0);

    for (const note of sortedNotes) {
        const pauseDuration = Math.round((note.time - lastTime) * 1000 * effectiveTempoMultiplier);
        if (pauseDuration > 10) {
            notes.push(`  {0, ${pauseDuration}${useDynamics ? ", 0" : ""}}`);
        }

        const noteDuration = Math.round(note.duration * 1000 * effectiveTempoMultiplier);
        const frequency = Math.round(midiNoteToFrequency(note.midi));
        const velocity = Math.round(note.velocity * 127);
        
        let noteString = `  {${frequency}, ${noteDuration}`;
        if (useDynamics) {
            noteString += `, ${velocity}`;
        }
        noteString += `}`;
        notes.push(noteString);

        lastTime = note.time + note.duration;
    }

    return { notes, lastTime };
}
