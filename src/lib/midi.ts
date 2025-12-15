

import type { Track, CodeGenerationOptions, AdvancedCodeParts, DuetCodeParts } from "@/lib/types";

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

function generateMelodyArray(track: Track, useDynamics: boolean, tempoMultiplier: number): { notes: string[], lastTime: number } {
    const sortedNotes = [...track.notes].sort((a, b) => a.time - b.time);
    const codeNotes: string[] = [];
    let lastTime = 0;
    const effectiveTempoMultiplier = 1.0 / (tempoMultiplier || 1.0);

    for (const note of sortedNotes) {
        const pauseDuration = Math.round((note.time - lastTime) * 1000 * effectiveTempoMultiplier);
        if (pauseDuration > 10) {
            codeNotes.push(`  {0, ${pauseDuration}${useDynamics ? ", 0" : ""}}`);
        }

        const noteDuration = Math.round(note.duration * 1000 * effectiveTempoMultiplier);
        const frequency = Math.round(midiNoteToFrequency(note.midi));
        const velocity = Math.round(note.velocity * 127);
        
        let noteString = `  {${frequency}, ${noteDuration}`;
        if (useDynamics) {
            noteString += `, ${velocity}`;
        }
        noteString += `}`;
        codeNotes.push(noteString);

        lastTime = note.time + note.duration;
    }
    return { notes: codeNotes, lastTime };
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


export function generateEsp32WebCode(
  track: Track,
  pin: number,
  options: CodeGenerationOptions
): string {
  if (!track || !options.wifiSsid) {
    return "// Select a track and provide Wi-Fi credentials.";
  }

  const { notes: melodyNotesArray } = generateMelodyArray(track, true, 1.0);
  const initialMelody = `String initialMelody = "${melodyNotesArray.join('\\n')}";`;

  const html = `
const char index_html[] PROGMEM = R"rawliteral(
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>ESP32 Melody Config</title>
    <style>
        body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; margin: 0; background-color: #121212; color: #e0e0e0; display: flex; justify-content: center; align-items: center; min-height: 100vh; }
        .container { width: 95%; max-width: 800px; background-color: #1e1e1e; padding: 20px; border-radius: 12px; box-shadow: 0 4px 20px rgba(0,0,0,0.4); }
        h1 { color: #bb86fc; text-align: center; border-bottom: 1px solid #333; padding-bottom: 10px; margin-top: 0; }
        .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(250px, 1fr)); gap: 20px; }
        .card { background-color: #2c2c2c; padding: 15px; border-radius: 8px; }
        .card h2 { margin-top: 0; font-size: 1.2em; color: #03dac6; border-bottom: 1px solid #444; padding-bottom: 8px; }
        label { display: block; margin: 10px 0 5px; color: #b0b0b0; }
        input, select, textarea { width: 100%; padding: 8px; box-sizing: border-box; background-color: #333; border: 1px solid #555; color: #e0e0e0; border-radius: 4px; }
        input[type="checkbox"] { width: auto; margin-right: 10px; }
        .checkbox-label { display: flex; align-items: center; }
        button { background-color: #bb86fc; color: #121212; border: none; padding: 10px 15px; border-radius: 4px; cursor: pointer; font-weight: bold; width: 100%; margin-top: 15px; transition: background-color 0.2s; }
        button:hover { background-color: #a365f7; }
        #status { text-align: center; margin-top: 15px; font-style: italic; color: #888; height: 20px; }
        .title-bar { display: flex; justify-content: space-between; align-items: center; }
        .title-bar span { font-size: 0.8em; color: #888; }
    </style>
</head>
<body>
    <div class="container">
        <div class="title-bar"><h1>ESP32 Melody Config</h1><span id="ws-status"></span></div>
        <div id="status">Loading...</div>
        <div class="grid">
            <div class="card">
                <h2>Playback Options</h2>
                <label for="gpioPin">Buzzer GPIO Pin</label>
                <input type="number" id="gpioPin">
                <label for="tempoMultiplier">Tempo Multiplier</label>
                <select id="tempoMultiplier">
                    <option value="0.5">0.5x</option><option value="0.75">0.75x</option><option value="1" selected>1.0x (Normal)</option><option value="1.25">1.25x</option><option value="1.5">1.5x</option><option value="2.0">2.0x</option>
                </select>
                <label for="maxDutyCycle">Max Duty Cycle (Volume)</label>
                <select id="maxDutyCycle">
                    <option value="32">32 (Quiet)</option><option value="64">64</option><option value="128" selected>128 (Default)</option><option value="192">192</option><option value="255">255 (Loud)</option>
                </select>
                <label class="checkbox-label"><input type="checkbox" id="useDynamics"> Use Note Dynamics (Velocity)</label>
            </div>
            <div class="card">
                <h2>Effects</h2>
                <label class="checkbox-label"><input type="checkbox" id="useVibrato"> Use Vibrato</label>
                <label for="fadeEffect">Fade Effect</label>
                <select id="fadeEffect">
                    <option value="0">None</option><option value="1">Fade In</option><option value="2">Fade Out</option><option value="3">Both</option>
                </select>
                <div id="fade-options">
                    <label for="fadeDuration">Fade Duration (ms)</label>
                    <input type="number" id="fadeDuration">
                    <label for="fadeSteps">Fade Steps</label>
                    <input type="number" id="fadeSteps">
                    <label for="minDutyCycle">Min Duty Cycle to Stop</label>
                    <input type="number" id="minDutyCycle">
                </div>
            </div>
            <div class="card" style="grid-column: 1 / -1;">
                <h2>Melody Data</h2>
                <label for="melody">Notes (Freq, Duration, Velocity)</label>
                <textarea id="melody" rows="10"></textarea>
            </div>
        </div>
        <button id="save-button">Save to ESP32</button>
    </div>

    <script>
        const gateway = \`ws://\${window.location.hostname}/ws\`;
        let websocket;
        const statusEl = document.getElementById('status');
        const wsStatusEl = document.getElementById('ws-status');
        const allElements = ['gpioPin', 'tempoMultiplier', 'maxDutyCycle', 'useDynamics', 'useVibrato', 'fadeEffect', 'fadeDuration', 'fadeSteps', 'minDutyCycle', 'melody'];
        
        function initWebSocket() {
            wsStatusEl.textContent = 'Connecting...';
            websocket = new WebSocket(gateway);
            websocket.onopen = onOpen;
            websocket.onclose = onClose;
            websocket.onmessage = onMessage;
        }

        function onOpen(event) {
            wsStatusEl.textContent = 'Connected';
            statusEl.textContent = 'Ready.';
            websocket.send(JSON.stringify({action: 'getSettings'}));
        }

        function onClose(event) {
            wsStatusEl.textContent = 'Disconnected';
            statusEl.textContent = 'Connection closed. Retrying...';
            setTimeout(initWebSocket, 2000);
        }

        function onMessage(event) {
            let data = JSON.parse(event.data);
            if (data.action === 'settings') {
                allElements.forEach(id => {
                    const el = document.getElementById(id);
                    if (el) {
                        if (el.type === 'checkbox') {
                            el.checked = data.settings[id];
                        } else if(el.tagName === 'TEXTAREA') {
                            el.value = data.settings[id].replace(/,/g, '\\n');
                        } else {
                            el.value = data.settings[id];
                        }
                    }
                });
                toggleFadeOptions();
                statusEl.textContent = 'Settings loaded.';
            } else if (data.action === 'saveStatus') {
                statusEl.textContent = data.success ? 'Settings saved successfully!' : 'Failed to save settings.';
            }
        }

        function toggleFadeOptions() {
            const fadeEffect = document.getElementById('fadeEffect').value;
            document.getElementById('fade-options').style.display = fadeEffect > 0 ? 'block' : 'none';
        }

        document.getElementById('fadeEffect').addEventListener('change', toggleFadeOptions);
        
        document.getElementById('save-button').addEventListener('click', () => {
            statusEl.textContent = 'Saving...';
            const settings = {};
            allElements.forEach(id => {
                const el = document.getElementById(id);
                if (el) {
                    if (el.type === 'checkbox') {
                        settings[id] = el.checked;
                    } else if (el.tagName === 'TEXTAREA') {
                        settings[id] = el.value.replace(/\\n/g, ',');
                    } else {
                        // Check if it's a float or int
                        if (id === 'tempoMultiplier') {
                            settings[id] = parseFloat(el.value);
                        } else {
                            settings[id] = parseInt(el.value, 10);
                        }
                    }
                }
            });
            websocket.send(JSON.stringify({action: 'saveSettings', settings: settings}));
        });

        window.addEventListener('load', initWebSocket);
    </script>
</body>
</html>
)rawliteral";
`;

const fadeEffectMap = {
    'none': 0,
    'in': 1,
    'out': 2,
    'both': 3
};

const code = `
#include <WiFi.h>
#include <ESPAsyncWebServer.h>
#include <Preferences.h>
#include "ArduinoJson.h"
#include <vector>

// =================== WIFI & SERVER CONFIG ===================
const char* ssid = "${options.wifiSsid}";
const char* password = "${options.wifiPassword || ''}";
AsyncWebServer server(80);
AsyncWebSocket ws("/ws");
Preferences preferences;

// =================== PLAYER CONFIGURATION (DEFAULTS) ===================
struct Config {
  int gpioPin = ${pin};
  float tempoMultiplier = ${options.tempoMultiplier.toFixed(2)}f;
  int maxDutyCycle = ${options.maxDutyCycle};
  bool useDynamics = ${options.useDynamics};
  bool useVibrato = ${options.useVibrato};
  int fadeEffect = ${fadeEffectMap[options.fadeEffect]};
  int fadeDuration = ${options.fadeDuration};
  int fadeSteps = ${options.fadeSteps};
  int minDutyCycle = ${options.minDutyCycle};
  String melody;
};

Config currentConfig;

struct NoteDef {
  int freq;
  int duration;
  int velocity;
};

// Task handles
TaskHandle_t playerTaskHandle = NULL;

// Melody data
std::vector<NoteDef> melodyVector;

// Constants
const int LEDC_CHANNEL = 0;
const float VIBRATO_DEPTH = 0.02;
const float VIBRATO_SPEED = 10.0;

${html}
${initialMelody}

void parseMelody(String melodyString) {
  melodyVector.clear();
  int p = 0;
  while(p < melodyString.length()) {
    int next_p = melodyString.indexOf('\\n', p);
    if (next_p == -1) next_p = melodyString.length();
    String noteStr = melodyString.substring(p, next_p);
    noteStr.trim();
    if(noteStr.startsWith("{")) {
       noteStr = noteStr.substring(1, noteStr.length() -1);
       noteStr.trim();
       
       int val1_p = noteStr.indexOf(',');
       int freq = noteStr.substring(0, val1_p).toInt();
       int val2_p = noteStr.indexOf(',', val1_p + 1);
       int dur = noteStr.substring(val1_p + 1, val2_p).toInt();
       int vel = noteStr.substring(val2_p + 1).toInt();
       melodyVector.push_back({freq, dur, vel});
    }
    p = next_p + 1;
  }
}

void loadSettings() {
  preferences.begin("melody-app", false);
  currentConfig.gpioPin = preferences.getInt("gpioPin", ${pin});
  currentConfig.tempoMultiplier = preferences.getFloat("tempo", ${options.tempoMultiplier.toFixed(2)}f);
  currentConfig.maxDutyCycle = preferences.getInt("maxDuty", ${options.maxDutyCycle});
  currentConfig.useDynamics = preferences.getBool("dynamics", ${options.useDynamics});
  currentConfig.useVibrato = preferences.getBool("vibrato", ${options.useVibrato});
  currentConfig.fadeEffect = preferences.getInt("fadeEffect", ${fadeEffectMap[options.fadeEffect]});
  currentConfig.fadeDuration = preferences.getInt("fadeDur", ${options.fadeDuration});
  currentConfig.fadeSteps = preferences.getInt("fadeSteps", ${options.fadeSteps});
  currentConfig.minDutyCycle = preferences.getInt("minDuty", ${options.minDutyCycle});
  currentConfig.melody = preferences.getString("melody", initialMelody);
  preferences.end();
  
  parseMelody(currentConfig.melody);
  ledcDetachPin(currentConfig.gpioPin);
  ledcAttachPin(currentConfig.gpioPin, LEDC_CHANNEL);
}

void saveSettings() {
  preferences.begin("melody-app", false);
  preferences.putInt("gpioPin", currentConfig.gpioPin);
  preferences.putFloat("tempo", currentConfig.tempoMultiplier);
  preferences.putInt("maxDuty", currentConfig.maxDutyCycle);
  preferences.putBool("dynamics", currentConfig.useDynamics);
  preferences.putBool("vibrato", currentConfig.useVibrato);
  preferences.putInt("fadeEffect", currentConfig.fadeEffect);
  preferences.putInt("fadeDur", currentConfig.fadeDuration);
  preferences.putInt("fadeSteps", currentConfig.fadeSteps);
  preferences.putInt("minDuty", currentConfig.minDutyCycle);
  preferences.putString("melody", currentConfig.melody);
  preferences.end();
  
  parseMelody(currentConfig.melody);
  ledcDetachPin(currentConfig.gpioPin);
  ledcAttachPin(currentConfig.gpioPin, LEDC_CHANNEL);
}

void onEvent(AsyncWebSocket *server, AsyncWebSocketClient *client, AwsEventType type, void *arg, uint8_t *data, size_t len) {
    if(type == WS_EVT_CONNECT){
        Serial.println("Websocket client connection received");
    } else if(type == WS_EVT_DISCONNECT){
        Serial.println("Client disconnected");
    } else if(type == WS_EVT_DATA){
        JsonDocument doc;
        deserializeJson(doc, (char*)data, len);

        String action = doc["action"];

        if (action == "getSettings") {
            JsonDocument outDoc;
            outDoc["action"] = "settings";
            JsonObject settings = outDoc.createNestedObject("settings");
            settings["gpioPin"] = currentConfig.gpioPin;
            settings["tempoMultiplier"] = currentConfig.tempoMultiplier;
            settings["maxDutyCycle"] = currentConfig.maxDutyCycle;
            settings["useDynamics"] = currentConfig.useDynamics;
            settings["useVibrato"] = currentConfig.useVibrato;
            settings["fadeEffect"] = currentConfig.fadeEffect;
            settings["fadeDuration"] = currentConfig.fadeDuration;
            settings["fadeSteps"] = currentConfig.fadeSteps;
            settings["minDutyCycle"] = currentConfig.minDutyCycle;
            settings["melody"] = currentConfig.melody;

            String output;
            serializeJson(outDoc, output);
            client->text(output);
        } else if (action == "saveSettings") {
            JsonObject settings = doc["settings"];
            
            currentConfig.gpioPin = settings["gpioPin"];
            currentConfig.tempoMultiplier = settings["tempoMultiplier"];
            currentConfig.maxDutyCycle = settings["maxDutyCycle"];
            currentConfig.useDynamics = settings["useDynamics"];
            currentConfig.useVibrato = settings["useVibrato"];
            currentConfig.fadeEffect = settings["fadeEffect"];
            currentConfig.fadeDuration = settings["fadeDuration"];
            currentConfig.fadeSteps = settings["fadeSteps"];
            currentConfig.minDutyCycle = settings["minDutyCycle"];
            currentConfig.melody = settings["melody"].as<String>();

            saveSettings();

            JsonDocument outDoc;
            outDoc["action"] = "saveStatus";
            outDoc["success"] = true;
            String output;
            serializeJson(outDoc, output);
            client->text(output);
        }
    }
}

void playNote(NoteDef note) {
  int duration = note.duration / currentConfig.tempoMultiplier;
  if (duration <= 0) return;

  if (note.freq > 0) {
    int dutyCycle;
    if (currentConfig.useDynamics) {
      dutyCycle = map(note.velocity, 0, 127, 30, currentConfig.maxDutyCycle);
    } else {
      dutyCycle = currentConfig.maxDutyCycle;
    }

    if (currentConfig.useVibrato) {
      unsigned long noteStartTime = millis();
      ledcWriteTone(LEDC_CHANNEL, note.freq);
      while (millis() - noteStartTime < duration) {
        float vibrato = 1.0 + VIBRATO_DEPTH * sin(2 * PI * VIBRATO_SPEED * (millis() - noteStartTime) / 1000.0);
        ledcWriteTone(LEDC_CHANNEL, note.freq * vibrato);
        ledcWrite(LEDC_CHANNEL, dutyCycle);
        delay(1);
      }
    } else if (currentConfig.fadeEffect != 0) {
        ledcWriteTone(LEDC_CHANNEL, note.freq);
        bool fadeIn = (currentConfig.fadeEffect == 1 || currentConfig.fadeEffect == 3);
        bool fadeOut = (currentConfig.fadeEffect == 2 || currentConfig.fadeEffect == 3);
        int fadeTime = currentConfig.fadeDuration;

        if (fadeTime * (fadeIn && fadeOut ? 2 : 1) > duration) {
            fadeTime = duration / (fadeIn && fadeOut ? 2 : 1);
        }

        if (fadeIn) {
            for (int i = 0; i <= currentConfig.fadeSteps; i++) {
                int dc = map(i, 0, currentConfig.fadeSteps, 0, dutyCycle);
                ledcWrite(LEDC_CHANNEL, dc);
                if (fadeTime > 0) delay(fadeTime / currentConfig.fadeSteps);
            }
        }

        ledcWrite(LEDC_CHANNEL, dutyCycle);
        int remainingDuration = duration - (fadeIn ? fadeTime : 0) - (fadeOut ? fadeTime : 0);
        if (remainingDuration > 0) delay(remainingDuration);

        if (fadeOut) {
            for (int i = currentConfig.fadeSteps; i >= 0; i--) {
                int dc = map(i, 0, currentConfig.fadeSteps, 0, dutyCycle);
                 if (dc < currentConfig.minDutyCycle) {
                    ledcWriteTone(LEDC_CHANNEL, 0);
                    ledcWrite(LEDC_CHANNEL, 0);
                    break;
                }
                ledcWrite(LEDC_CHANNEL, dc);
                if (fadeTime > 0) delay(fadeTime / currentConfig.fadeSteps);
            }
        }
    } else {
      ledcWriteTone(LEDC_CHANNEL, note.freq);
      ledcWrite(LEDC_CHANNEL, dutyCycle);
      delay(duration);
    }
  } else {
    ledcWriteTone(LEDC_CHANNEL, 0);
    delay(duration);
  }
  ledcWriteTone(LEDC_CHANNEL, 0);
}

void playerTask(void *pvParameters) {
  while (true) {
    if (melodyVector.size() > 0) {
        for (const auto& note : melodyVector) {
            playNote(note);
        }
    }
    Serial.println("Melody finished. Restarting in 5 seconds.");
    vTaskDelay(5000 / portTICK_PERIOD_MS);
  }
}

void setup() {
  Serial.begin(115200);
  ledcSetup(LEDC_CHANNEL, 5000, 8);
  
  loadSettings();

  WiFi.begin(ssid, password);
  while (WiFi.status() != WL_CONNECTED) {
    delay(1000);
    Serial.println("Connecting to WiFi...");
  }
  Serial.println(WiFi.localIP());

  ws.onEvent(onEvent);
  server.addHandler(&ws);

  server.on("/", HTTP_GET, [](AsyncWebServerRequest *request){
    request->send_P(200, "text/html", index_html);
  });
  
  server.begin();

  xTaskCreate(
      playerTask,       // Task function
      "Player Task",    // Name of the task
      10000,            // Stack size of task
      NULL,             // Parameter of the task
      1,                // Priority of the task
      &playerTaskHandle // Task handle to keep track of created task
  );
}

void loop() {
  ws.cleanupClients();
  // Main loop is handled by the player task and web server events
  vTaskDelay(10 / portTICK_PERIOD_MS);
}
`;
return code;
}

function getMelodyArrayAsString(track: Track, tempoMultiplier: number): string {
  const sortedNotes = [...track.notes].sort((a, b) => a.time - b.time);
  let codeNotes: string[] = [];
  let lastTime = 0;
  const effectiveTempoMultiplier = 1.0 / (tempoMultiplier || 1.0);

  for (const note of sortedNotes) {
      const pauseDuration = Math.round((note.time - lastTime) * 1000 * effectiveTempoMultiplier);
      if (pauseDuration > 10) {
          codeNotes.push(`  {0, ${pauseDuration}, 0}`);
      }

      const noteDuration = Math.round(note.duration * 1000 * effectiveTempoMultiplier);
      const frequency = Math.round(midiNoteToFrequency(note.midi));
      const velocity = Math.round(note.velocity * 127);
      
      codeNotes.push(`  {${frequency}, ${noteDuration}, ${velocity}}`);

      lastTime = note.time + note.duration;
  }
  return `{\n${codeNotes.join(',\n')}\n};`;
}

export function generateEsp32DuetCode(
  tracks: [Track, Track],
  options: [CodeGenerationOptions, CodeGenerationOptions]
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

  const melody1ArrayString = `const NoteDef melody1[] = ${getMelodyArrayAsString(track1, options1.tempoMultiplier)}`;
  const melody2ArrayString = `const NoteDef melody2[] = ${getMelodyArrayAsString(track2, options2.tempoMultiplier)}`;
  const numNotes1String = `const int numNotes1 = sizeof(melody1) / sizeof(melody1[0]);`;
  const numNotes2String = `const int numNotes2 = sizeof(melody2) / sizeof(melody2[0]);`;
  
  const headerFile = `/*
 * MidiMelody - Duet Melody Header File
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
  ledcSetup(player1.ledLedcChannel, 5000, 8); // LED
  ledcAttachPin(player1.ledPin, player1.ledLedcChannel);

  // Setup Player 2
  ledcSetup(player2.buzzerLedcChannel, 5000, 8); // Buzzer
  ledcAttachPin(player2.buzzerPin, player2.buzzerLedcChannel);
  ledcSetup(player2.ledLedcChannel, 5000, 8); // LED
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
  player1.currentNoteIndex = 0;
  player1.isFinished = (player1.numNotes == 0);
  player1.noteStartTime = millis();

  player2.currentNoteIndex = 0;
  player2.isFinished = (player2.numNotes == 0);
  player2.noteStartTime = millis();
}

void updatePlayer(Player& player) {
  if (player.isFinished) {
    return;
  }
  
  unsigned long currentTime = millis();
  
  if (currentTime - player.noteStartTime >= player.melody[player.currentNoteIndex].duration) {
    player.currentNoteIndex++;

    if (player.currentNoteIndex >= player.numNotes) {
      player.isFinished = true;
      ledcWriteTone(player.buzzerLedcChannel, 0); // Turn off buzzer
      ledcWrite(player.ledLedcChannel, 0);       // Turn off LED
      return;
    }
    
    player.noteStartTime = currentTime;
    NoteDef currentNote = player.melody[player.currentNoteIndex]; // Get the new current note

    // ======================= LED UPDATE WITH MORE VISIBLE CHANGES =======================
    if (currentNote.freq > 0) {
        // -------------------- BUZZER --------------------
        int buzzerDutyCycle;
        if (player.useDynamics) {
            buzzerDutyCycle = map(currentNote.velocity, 0, 127, 30, player.maxDutyCycle);
        } else {
            buzzerDutyCycle = player.maxDutyCycle;
        }
        ledcWriteTone(player.buzzerLedcChannel, currentNote.freq);
        ledcWrite(player.buzzerLedcChannel, buzzerDutyCycle);

        // -------------------- LED --------------------
        // 1️⃣ Normalize frequency
        float normFreq = (float)(currentNote.freq - player.ledMinFreq) /
                        (player.ledMaxFreq - player.ledMinFreq);

        // 2️⃣ Exponential brightness curve (human eye perceives non-linear)
        float brightnessCurve = pow(normFreq, 2.8); // adjust 2.0–3.5 for stronger effect

        // 3️⃣ Optional: step quantization for big jumps
        int steps = 6; // fewer steps = bigger jumps per note
        int stepValue = map(brightnessCurve * 1000, 0, 1000, 0, steps - 1);
        int ledDutyCycle = map(stepValue, 0, steps - 1, 40, 255); // map to visible brightness

        // 4️⃣ Write to LED channel
        ledcWrite(player.ledLedcChannel, constrain(ledDutyCycle, 0, 255));
    } else {
        // Pause - turn off everything
        ledcWriteTone(player.buzzerLedcChannel, 0);
        ledcWrite(player.ledLedcChannel, 0);
    }
  }
}
`;

const fullIno = `/*
 * MidiMelody - Non-Blocking Duet Player (Full Sketch)
 */
#include "Arduino.h"

// --- Note & Player Definitions ---
struct NoteDef {
  int freq;
  int duration;
  int velocity;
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


// --- Melody Data ---
// Melody for Player 1
${melody1ArrayString}
${numNotes1String}

// Melody for Player 2
${melody2ArrayString}
${numNotes2String}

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


    
