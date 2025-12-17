
'use client';

import { useState, useTransition, useEffect, useActionState, useRef } from 'react';
import { Music4, Settings2, Sparkles, Music, Users } from "lucide-react";
import { cn } from '@/lib/utils';
import { useToast } from "@/hooks/use-toast";
import * as Tone from "tone";
import { parseMidiFile } from "@/app/actions";
import type { MidiData, Track, CodeGenerationOptions } from "@/lib/types";

import MidiUploader from '@/components/MidiUploader';
import TrackSelector from '@/components/TrackSelector';
import CodeGenerator from '@/components/CodeGenerator';
import AdvancedCodeGenerator from '@/components/AdvancedCodeGenerator';
import DuetTrackSelector from '@/components/DuetTrackSelector';
import DuetCodeGenerator from '@/components/DuetCodeGenerator';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Loader2 } from 'lucide-react';
import { generateEsp32Code, generateEsp32DuetCode } from "@/lib/midi";


const initialState: { data: MidiData | null; error: string | null } = {
  data: null,
  error: null,
};


export default function Home() {
  const [activeTab, setActiveTab] = useState('midi-processor');

  const [formState, formAction] = useActionState(parseMidiFile, initialState);
  const [isPending, startTransition] = useTransition();
  const { toast } = useToast();

  const [midiData, setMidiData] = useState<MidiData | null>(null);
  const [originalFileName, setOriginalFileName] = useState<string | null>(null);
  // For single track mode
  const [selectedTrackIndex, setSelectedTrackIndex] = useState<number | null>(null);
  // For duet mode
  const [selectedDuetIndices, setSelectedDuetIndices] = useState<number[]>([]);


  const [playingState, setPlayingState] = useState<{ isPlaying: boolean; trackIndex: number | null | 'all' | string }>({ isPlaying: false, trackIndex: null });
  const synths = useRef<Tone.PolySynth[]>([]);
  const scheduledEvents = useRef<number[]>([]);
  const currentlyPlayingRef = useRef(playingState);

  // Options for single melody generator
  const [codeOptions, setCodeOptions] = useState<CodeGenerationOptions>({
    useVibrato: false,
    fadeEffect: 'none',
    fadeDuration: 50,
    useDynamics: true,
    fadeSteps: 40,
    minDutyCycle: 20,
    maxDutyCycle: 128,
    tempoMultiplier: 1.0,
  });
  const [gpioPin, setGpioPin] = useState<number>(25);

  // Options for duet generator
  const [duetOptions, setDuetOptions] = useState<[CodeGenerationOptions, CodeGenerationOptions]>([
    {
      ...codeOptions,
      gpioPin: 25,
      ledPin: 32,
      ledMinFreq: 60,
      ledMaxFreq: 1100,
      ledMinBrightness: 20,
      ledMaxBrightness: 255,
    },
    {
      ...codeOptions,
      gpioPin: 26,
      ledPin: 33,
      ledMinFreq: 60,
      ledMaxFreq: 1100,
      ledMinBrightness: 20,
      ledMaxBrightness: 255,
    },
  ]);


  useEffect(() => {
    currentlyPlayingRef.current = playingState;
  }, [playingState]);

  useEffect(() => {
    return () => {
      // Cleanup on unmount
      stopPlayback();
    };
  }, []);

  const setupSynths = (tracks: Track[]) => {
      // Dispose old synths
      synths.current.forEach(synth => synth.dispose());
      // Create new synths for the new tracks
      synths.current = tracks.map(() => new Tone.PolySynth(Tone.Synth).toDestination());
  };

  const stopPlayback = () => {
    Tone.Transport.stop();
    Tone.Transport.cancel();
    scheduledEvents.current.forEach(id => Tone.Transport.clear(id));
    scheduledEvents.current = [];
    if (synths.current) {
        synths.current.forEach(synth => {
            if(synth && !synth.disposed) {
                synth.releaseAll();
            }
        });
    }
    setPlayingState({ isPlaying: false, trackIndex: null });
  };
  
  const playTracks = async (trackIndices: number[], playIdentifier: number | 'all' | string) => {
    if (playingState.isPlaying && playingState.trackIndex === playIdentifier) {
      stopPlayback();
      return;
    }
  
    if (playingState.isPlaying) {
      stopPlayback();
    }
  
    await Tone.start();
    if (!midiData) return;
  
    setPlayingState({ isPlaying: true, trackIndex: playIdentifier });
  
    const now = Tone.now();
    let maxDuration = 0;
    const events: number[] = [];
  
    trackIndices.forEach((trackIndex) => {
      const track = midiData.tracks[trackIndex];
      const synth = synths.current[trackIndex];
      if (synth && track.notes.length > 0) {
        track.notes.forEach((note) => {
          const eventId = Tone.Transport.schedule((time) => {
            if (synth && !synth.disposed) {
              synth.triggerAttackRelease(note.name, note.duration, time, note.velocity);
            }
          }, note.time);
          events.push(eventId);
        });
  
        const trackDuration = track.notes.reduce((max, note) => Math.max(max, note.time + note.duration), 0);
        if (trackDuration > maxDuration) {
          maxDuration = trackDuration;
        }
      }
    });
  
    if (events.length > 0) {
      const stopEvent = Tone.Transport.scheduleOnce(() => {
        if (currentlyPlayingRef.current.isPlaying && currentlyPlayingRef.current.trackIndex === playIdentifier) {
          stopPlayback();
        }
      }, maxDuration + 0.5);
      events.push(stopEvent);
  
      scheduledEvents.current = events;
      Tone.Transport.start(now);
    } else {
      // No notes to play, revert state
      setPlayingState({ isPlaying: false, trackIndex: null });
    }
  };

  useEffect(() => {
    if (formState.data) {
      stopPlayback(); // Stop any playback from previous file
      setMidiData(formState.data);
      setupSynths(formState.data.tracks);
      // Reset selections
      setSelectedTrackIndex(formState.data.melodyTrackIndex);
      setSelectedDuetIndices([]);
    }
    if (formState.error) {
      toast({
        variant: "destructive",
        title: "Oh no! Something went wrong.",
        description: formState.error,
      });
    }
  }, [formState, toast]);

  const handleFormSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const file = formData.get("midiFile") as File;
    if (!file || file.size === 0) {
       toast({
        variant: "destructive",
        title: "No file selected",
        description: "Please select a MIDI file to process.",
      });
      return;
    }
    stopPlayback();
    setMidiData(null);
    setOriginalFileName(file.name.replace(/\.mid(i)?$/, ''));
    setSelectedTrackIndex(null);
    setSelectedDuetIndices([]);
    startTransition(() => {
      formAction(formData);
    });
  };

  const commonMidiUploader = (
    <MidiUploader 
        isPending={isPending}
        handleFormSubmit={handleFormSubmit}
    />
  );


  return (
    <div className="relative min-h-screen">
      <main className="pb-24">
        <Dialog open={isPending}>
            <DialogContent className="sm:max-w-[425px]" onInteractOutside={(e) => e.preventDefault()}>
            <DialogHeader>
                <DialogTitle className="text-center">Processing MIDI</DialogTitle>
            </DialogHeader>
            <div className="flex flex-col items-center justify-center p-8 space-y-4">
                <Loader2 className="w-16 h-16 animate-spin text-primary" />
                <p className="text-muted-foreground">Please wait while we analyze your melody...</p>
            </div>
            </DialogContent>
        </Dialog>
        
        <div className={cn(activeTab !== 'midi-processor' && 'hidden')}>
            <div className="container mx-auto px-4 py-8 md:py-12 space-y-8">
              {commonMidiUploader}
              {midiData && (
                  <div className="animate-in fade-in-50 duration-500">
                      <TrackSelector
                          midiData={midiData}
                          selectedTrackIndex={selectedTrackIndex}
                          onTrackSelect={setSelectedTrackIndex}
                          playingState={playingState}
                          onPlay={playTracks}
                      />
                  </div>
              )}
              {midiData && selectedTrackIndex !== null && (
                   <div className="animate-in fade-in-50 duration-500 mt-8">
                      <CodeGenerator 
                          midiData={midiData}
                          originalFileName={originalFileName}
                          selectedTrackIndex={selectedTrackIndex}
                          options={codeOptions}
                          onOptionChange={setCodeOptions}
                          gpioPin={gpioPin}
                          onGpioPinChange={setGpioPin}
                          generatorFn={generateEsp32Code}
                      />
                   </div>
              )}
            </div>
        </div>

        <div className={cn(activeTab !== 'duet-mode' && 'hidden')}>
            <div className="container mx-auto px-4 py-8 md:py-12 space-y-8">
              {commonMidiUploader}
              {midiData && (
                <div className="animate-in fade-in-50 duration-500">
                    <DuetTrackSelector
                        midiData={midiData}
                        selectedTrackIndices={selectedDuetIndices}
                        onTrackSelect={setSelectedDuetIndices}
                        playingState={playingState}
                        onPlay={playTracks}
                    />
                </div>
              )}
              {midiData && selectedDuetIndices.length === 2 && (
                 <div className="animate-in fade-in-50 duration-500 mt-8">
                    <DuetCodeGenerator 
                        midiData={midiData}
                        originalFileName={originalFileName}
                        selectedTrackIndices={selectedDuetIndices}
                        options={duetOptions}
                        onOptionChange={setDuetOptions}
                        generatorFn={generateEsp32DuetCode}
                    />
                 </div>
              )}
            </div>
        </div>


        <div className={cn(activeTab !== 'advanced-mode' && 'hidden')}>
            <div className="container mx-auto px-4 py-8 md:py-12">
              {midiData ? (
                <div className="animate-in fade-in-50 duration-500 space-y-8">
                  <AdvancedCodeGenerator 
                    midiData={midiData}
                    originalFileName={originalFileName}
                    selectedTrackIndex={selectedTrackIndex}
                    options={codeOptions}
                    onOptionChange={setCodeOptions}
                    gpioPin={gpioPin}
                    onGpioPinChange={setGpioPin}
                  />
                </div>
              ) : (
                <div className="flex flex-col items-center text-center mb-12">
                    <Sparkles className="w-16 h-16 mb-4 text-primary" />
                    <h1 className="text-4xl md:text-5xl font-bold tracking-tighter font-headline">
                        Advanced Features
                    </h1>
                    <p className="mt-4 max-w-2xl text-lg text-muted-foreground">
                        Upload a MIDI file and select a track to see advanced code generation options.
                    </p>
                </div>
              )}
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
            <Music className="w-6 h-6" />
            <span className="text-xs font-medium">Melody</span>
          </button>
          <button
            onClick={() => setActiveTab('duet-mode')}
            className={cn(
              "flex flex-col items-center justify-center w-full h-full gap-1 transition-colors",
              activeTab === 'duet-mode' ? "text-primary" : "text-muted-foreground hover:text-foreground"
            )}
          >
            <Users className="w-6 h-6" />
            <span className="text-xs font-medium">Duet</span>
          </button>
          <button
            onClick={() => setActiveTab('advanced-mode')}
            className={cn(
              "flex flex-col items-center justify-center w-full h-full gap-1 transition-colors",
              activeTab === 'advanced-mode' ? "text-primary" : "text-muted-foreground hover:text-foreground"
            )}
          >
            <Sparkles className="w-6 h-6" />
            <span className="text-xs font-medium">Advanced</span>
          </button>
        </nav>
      </div>
    </div>
  );
}
