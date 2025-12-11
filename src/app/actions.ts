"use server";

import { Midi } from "@tonejs/midi";
import { detectMelodyTrack } from "@/lib/midi";
import type { MidiData, Track } from "@/lib/types";

export async function parseMidiFile(
  prevState: any,
  formData: FormData
): Promise<{ data: MidiData | null; error: string | null }> {
  const file = formData.get("midiFile") as File;
  
  if (!file || file.size === 0) {
    return { data: null, error: "No file uploaded or file is empty." };
  }

  if (!file.name.endsWith('.mid') && !file.name.endsWith('.midi') && file.type !== "audio/midi" && file.type !== "audio/mid") {
    return { data: null, error: "Invalid file type. Please upload a .mid file." };
  }

  try {
    const buffer = await file.arrayBuffer();
    const midi = new Midi(buffer);

    const tracks: Track[] = midi.tracks.map((track) => ({
      name: track.name,
      channel: track.channel,
      instrument: track.instrument.name,
      notes: track.notes.map((note) => ({
        name: note.name,
        midi: note.midi,
        velocity: note.velocity,
        time: note.time,
        duration: note.duration,
      })),
    }));

    const melodyTrackIndex = detectMelodyTrack(tracks);
    
    const data: MidiData = {
      tracks,
      bpm: midi.header.tempos[0]?.bpm || 120,
      ppq: midi.header.ppq,
      melodyTrackIndex,
    };

    return { data, error: null };
  } catch (e) {
    console.error("MIDI Parsing Error:", e);
    return { data: null, error: "Failed to parse the MIDI file. It might be corrupted or in an unsupported format." };
  }
}
