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

  code += `
// --- Track: ${track.name || `Track ${track.channel}`} on Pin ${pin} ---
const int BUZZER_PIN = ${pin};
const int LEDC_CHANNEL = 0;

struct NoteDef {
  int freq;
  int duration;
  ${options.useDynamics ? 'int velocity;' : ''}
};

`;

  if (!track || track.notes.length === 0) {
      code += `const NoteDef melody[] = {};\n`;
      code += `const int numNotes = 0;\n`;
  } else {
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

int current_note_index = 0;
unsigned long note_start_time = 0;

void loop() {
  unsigned long current_time = millis();

  if (current_note_index < numNotes) {
    // Check if the current note has finished playing
    if (current_time - note_start_time >= melody[current_note_index].duration) {
      note_start_time = current_time; // Start time for the new note
      const auto& note = melody[current_note_index];
      playNote(note.freq, note.duration${options.useDynamics ? ', note.velocity' : ''});
      current_note_index++;
    }
  } else {
    // Melody finished, silence the buzzer
    ledcWriteTone(LEDC_CHANNEL, 0);
    Serial.println("Melody finished. Restarting in 5 seconds.");
    delay(5000);
    current_note_index = 0;
    note_start_time = millis();
  }
}
`;

  let playNoteFunction = `
void playNote(int freq, int duration${options.useDynamics ? ', int velocity' : ''}) {
  if (freq > 0) {
    ${options.useDynamics ? 'int dutyCycle = map(velocity, 0, 127, 30, 255);' : 'int dutyCycle = 128;'}
    ledcWriteTone(LEDC_CHANNEL, freq);
    ledcWrite(LEDC_CHANNEL, dutyCycle);
  } else {
    ledcWriteTone(LEDC_CHANNEL, 0); // Silence for a pause
  }
}
`;
  code += playNoteFunction;

  return code;
}
