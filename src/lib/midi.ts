import type { Track } from "@/lib/types";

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

// Generate ESP32 code from a track
export function generateEsp32Code(track: Track, gpioPin: number = 4): string {
  if (!track || track.notes.length === 0) {
    return "// No notes found in this track to generate code.";
  }

  const trackName = track.name || `Track ${track.channel}`;

  const timedEvents: { time: number, type: 'on' | 'off', freq: number, name: string }[] = [];
  track.notes.forEach(note => {
    const frequency = Math.round(midiNoteToFrequency(note.midi));
    timedEvents.push({ time: note.time, type: 'on', freq: frequency, name: note.name });
    timedEvents.push({ time: note.time + note.duration, type: 'off', freq: frequency, name: note.name });
  });

  timedEvents.sort((a, b) => a.time - b.time);

  if (timedEvents.length === 0) {
    return "// No valid notes to generate code from.";
  }

  let codeNotes = [];
  let lastTime = 0;

  for (let i = 0; i < timedEvents.length; i++) {
    const event = timedEvents[i];
    const duration = Math.round((event.time - lastTime) * 1000);

    if (duration > 10) {
        const activeNotes = timedEvents.filter(e => e.time <= lastTime && (e.time + track.notes.find(n => n.name === e.name && n.time === e.time)?.duration!) > lastTime && e.type === 'on');
        const lastNote = activeNotes[activeNotes.length - 1];
        const freq = lastNote ? lastNote.freq : 0;
        const name = lastNote ? ` // ${lastNote.name}` : " // pause";
        codeNotes.push(`  {${freq}, ${duration}},${name}`);
    }
    lastTime = event.time;
  }

  const notesString = codeNotes.join('\n');

  return `/*
 * MidiMelody - ESP32 Buzzer Code
 * Track: ${trackName}
 *
 * Upload this code to your ESP32 board.
 * Connect a passive buzzer to GPIO ${gpioPin} and GND.
 */

#include "Arduino.h"

// Pin connected to the buzzer
const int BUZZER_PIN = ${gpioPin};

// Melody definition: {frequency, duration_in_ms}
// A frequency of 0 means a pause.
const int melody[][2] = {
${notesString}
};

const int numNotes = sizeof(melody) / sizeof(melody[0]);

void setup() {
  // Use first channel of 16 channels (started from zero)
  ledcSetup(0, 5000, 8); // channel 0, 5000 Hz, 8-bit resolution
  // Attach the channel to the GPIO to be controlled
  ledcAttachPin(BUZZER_PIN, 0);

  Serial.begin(115200);
  Serial.println("MidiMelody player started!");
}

void playNote(int frequency, int duration) {
  if (frequency > 0) {
    ledcWriteTone(0, frequency);
  } else {
    ledcWriteTone(0, 0); // Silence
  }
  delay(duration);
  ledcWriteTone(0, 0); // Stop tone
}

void loop() {
  Serial.println("Playing melody...");
  for (int i = 0; i < numNotes; i++) {
    int frequency = melody[i][0];
    int duration = melody[i][1];
    playNote(frequency, duration);
  }
  
  Serial.println("Melody finished. Restarting in 5 seconds.");
  // Wait 5 seconds before replaying
  delay(5000);
}
`;
}
