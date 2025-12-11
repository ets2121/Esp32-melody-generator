import type { Track, CodeGenerationOptions } from "@/lib/types";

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

// Generate ESP32 code from one or more tracks
export function generateEsp32Code(
  tracks: Track[],
  pins: number[],
  options: CodeGenerationOptions
): string {
  if (!tracks || tracks.length === 0) {
    return "// No tracks selected to generate code.";
  }
  if (tracks.length !== pins.length) {
    return "// Error: Mismatch between selected tracks and assigned pins.";
  }

  let code = `/*
 * MidiMelody - ESP32 Buzzer Code
 * Tracks: ${tracks.map(t => t.name || `Track ${t.channel}`).join(', ')}
 *
 * Upload this code to your ESP32 board.
 * Connect passive buzzers to the specified GPIO pins and GND.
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

  tracks.forEach((track, i) => {
    code += `
// --- Track ${i + 1}: ${track.name || `Track ${track.channel}`} on Pin ${pins[i]} ---
const int BUZZER_PIN_${i} = ${pins[i]};
const int LEDC_CHANNEL_${i} = ${i};

struct NoteDef_${i} {
  int freq;
  int duration;
  ${options.useDynamics ? 'int velocity;' : ''}
};

`;
    if (!track || track.notes.length === 0) {
      code += `const NoteDef_${i} melody_${i}[] = {};\n`;
      code += `const int numNotes_${i} = 0;\n`;
      return;
    }

    const timedEvents: { time: number, type: 'on' | 'off', freq: number, name: string, velocity: number, duration: number }[] = [];
    track.notes.forEach(note => {
      const frequency = Math.round(midiNoteToFrequency(note.midi));
      timedEvents.push({ time: note.time, type: 'on', freq: frequency, name: note.name, velocity: Math.round(note.velocity * 127), duration: note.duration });
      timedEvents.push({ time: note.time + note.duration, type: 'off', freq: frequency, name: note.name, velocity: 0, duration: 0 });
    });

    timedEvents.sort((a, b) => a.time - b.time);

    let codeNotes: string[] = [];
    let lastTime = 0;
    
    // This logic creates a sequence of notes and pauses from the MIDI data
    for (let j = 0; j < timedEvents.length; j++) {
      const event = timedEvents[j];
      const duration = Math.round((event.time - lastTime) * 1000);
      
      if (duration > 5) {
          const activeNotes = timedEvents.filter(e => e.type === 'on' && e.time <= lastTime && (e.time + e.duration) > lastTime);
          const lastNote = activeNotes[activeNotes.length - 1];

          let freq = 0;
          let velocity = 0;
          let name = "// pause";
          if(lastNote) {
              freq = lastNote.freq;
              velocity = lastNote.velocity;
              name = `// ${lastNote.name}`;
          }

          if (options.useDynamics) {
              codeNotes.push(`  {${freq}, ${duration}, ${velocity}},${name}`);
          } else {
              codeNotes.push(`  {${freq}, ${duration}},${name}`);
          }
      }
      lastTime = event.time;
    }
    
    code += `const NoteDef_${i} melody_${i}[] = {\n${codeNotes.join('\n')}\n};\n`;
    code += `const int numNotes_${i} = sizeof(melody_${i}) / sizeof(melody_${i}[0]);\n`;
  });

  code += `
void setup() {
  Serial.begin(115200);
${tracks.map((_, i) => `  ledcSetup(LEDC_CHANNEL_${i}, 5000, 8); // Channel ${i}, 5kHz, 8-bit resolution
  ledcAttachPin(BUZZER_PIN_${i}, LEDC_CHANNEL_${i});`).join('\n')}
  Serial.println("MidiMelody player started!");
}

// Track state variables
${tracks.map((_, i) => `
int current_note_index_${i} = 0;
unsigned long note_start_time_${i} = 0;
`).join('')}

void loop() {
  unsigned long current_time = millis();
  bool all_tracks_done = true;

${tracks.map((_, i) => `
  // --- Track ${i+1} Logic ---
  if (current_note_index_${i} < numNotes_${i}) {
    all_tracks_done = false;
    // Check if the current note has finished playing
    if (current_time - note_start_time_${i} >= melody_${i}[current_note_index_${i}].duration) {
      note_start_time_${i} = current_time; // Start time for the new note
      const auto& note = melody_${i}[current_note_index_${i}];
      playNote_${i}(note.freq, note.duration${options.useDynamics ? ', note.velocity' : ''});
      current_note_index_${i}++;
    }
  }
`).join('\n')}

  if (all_tracks_done) {
    Serial.println("Melody finished. Restarting in 5 seconds.");
    delay(5000);
    // Reset all tracks
${tracks.map((_, i) => `    current_note_index_${i} = 0;
    note_start_time_${i} = millis();
`).join('')}
  }
}
`;

  tracks.forEach((_, i) => {
    let playNoteFunction = `
void playNote_${i}(int freq, int duration${options.useDynamics ? ', int velocity' : ''}) {
  if (freq == 0) {
    ledcWriteTone(LEDC_CHANNEL_${i}, 0); // Silence for pause
    return;
  }
  
  ${options.useDynamics ? 'int dutyCycle = map(velocity, 0, 127, 30, 255);' : 'int dutyCycle = 128;'}
  
  // No delay() here, main loop handles timing. Just start the note.
  ledcWriteTone(LEDC_CHANNEL_${i}, freq);
  ledcWrite(LEDC_CHANNEL_${i}, dutyCycle);

  // The vibrato and fade effects are complex in a non-blocking loop,
  // so they are simplified here to just starting the note.
  // For full effect, a more advanced scheduler would be needed.
}
`;
    // For simplicity and to fix the no-sound bug, let's remove the complex effects
    // that were causing issues in the non-blocking loop.
    let simplePlayNote = `
void playNote_${i}(int freq, int duration${options.useDynamics ? ', int velocity' : ''}) {
  if (freq > 0) {
    ${options.useDynamics ? 'int dutyCycle = map(velocity, 0, 127, 30, 255);' : 'int dutyCycle = 128;'}
    ledcWriteTone(LEDC_CHANNEL_${i}, freq);
    ledcWrite(LEDC_CHANNEL_${i}, dutyCycle);
  } else {
    ledcWriteTone(LEDC_CHANNEL_${i}, 0); // Silence for a pause
  }
}
`;
    code += simplePlayNote;
  });

  return code;
}
