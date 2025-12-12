
'use client';

import { useState } from 'react';
import { Music4, Settings2 } from "lucide-react";
import MidiProcessor from "@/components/MidiProcessor";
import { cn } from '@/lib/utils';

export default function Home() {
  const [activeTab, setActiveTab] = useState('midi-processor');

  return (
    <div className="relative min-h-screen">
      <main className="pb-24">
        <div className={cn(activeTab !== 'midi-processor' && 'hidden')}>
          <div className="container mx-auto px-4 py-8 md:py-12">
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
          </div>
        </div>

        <div className={cn(activeTab !== 'new-section' && 'hidden')}>
            <div className="container mx-auto px-4 py-8 md:py-12">
                <div className="flex flex-col items-center text-center mb-12">
                    <Settings2 className="w-16 h-16 mb-4 text-primary" />
                    <h1 className="text-4xl md:text-5xl font-bold tracking-tighter font-headline">
                        New Section
                    </h1>
                    <p className="mt-4 max-w-2xl text-lg text-muted-foreground">
                        This section is ready for new content.
                    </p>
                </div>
                 {/* Placeholder for new content */}
                 <div className="flex items-center justify-center h-64 border-2 border-dashed rounded-lg">
                    <p className="text-muted-foreground">Waiting for instructions...</p>
                 </div>
            </div>
        </div>
      </main>

      {/* Bottom Tab Navigator */}
      <div className="fixed bottom-0 left-0 right-0 h-16 bg-background border-t shadow-lg z-50">
        <nav className="flex justify-around items-center h-full max-w-md mx-auto">
          <button
            onClick={() => setActiveTab('midi-processor')}
            className={cn(
              "flex flex-col items-center justify-center w-full h-full gap-1 transition-colors",
              activeTab === 'midi-processor' ? "text-primary" : "text-muted-foreground hover:text-foreground"
            )}
          >
            <Music4 className="w-6 h-6" />
            <span className="text-xs font-medium">Midi Melody</span>
          </button>
          <button
            onClick={() => setActiveTab('new-section')}
            className={cn(
              "flex flex-col items-center justify-center w-full h-full gap-1 transition-colors",
              activeTab === 'new-section' ? "text-primary" : "text-muted-foreground hover:text-foreground"
            )}
          >
            <Settings2 className="w-6 h-6" />
            <span className="text-xs font-medium">New Section</span>
          </button>
        </nav>
      </div>
    </div>
  );
}
