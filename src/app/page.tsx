import { Music4 } from "lucide-react";
import MidiProcessor from "@/components/MidiProcessor";

export default function Home() {
  return (
    <main className="container mx-auto px-4 py-8 md:py-12">
      <div className="flex flex-col items-center text-center mb-12">
        <Music4 className="w-16 h-16 mb-4 text-primary" />
        <h1 className="text-4xl md:text-5xl font-bold tracking-tighter font-headline">
          MidiMelody
        </h1>
        <p className="mt-4 max-w-2xl text-lg text-muted-foreground">
          Upload your MIDI file, and we'll automatically detect the melody and generate ESP32 buzzer code for you.
        </p>
      </div>

      <MidiProcessor />
    </main>
  );
}
