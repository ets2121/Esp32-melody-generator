"use client";

import { useState, useTransition, useEffect, useActionState, useRef } from "react";
import { UploadCloud, Download, Loader2, Copy, Play, Square, Music } from "lucide-react";
import { parseMidiFile } from "@/app/actions";
import { generateEsp32Code } from "@/lib/midi";
import type { MidiData, Track } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import * as Tone from "tone";

const initialState: { data: MidiData | null; error: string | null } = {
  data: null,
  error: null,
};

export default function MidiProcessor() {
  const [formState, formAction] = useActionState(parseMidiFile, initialState);
  const [isPending, startTransition] = useTransition();
  const { toast } = useToast();

  const [midiData, setMidiData] = useState<MidiData | null>(null);
  const [selectedTrackIndex, setSelectedTrackIndex] = useState<number | null>(null);
  const [generatedCode, setGeneratedCode] = useState<string>("");
  const [gpioPin, setGpioPin] = useState<number>(4);
  
  const [playingState, setPlayingState] = useState<{ isPlaying: boolean; trackIndex: number | null }>({ isPlaying: false, trackIndex: null });
  const synths = useRef<Tone.PolySynth[]>([]);
  const scheduledEvents = useRef<number[]>([]);
  const currentlyPlayingRef = useRef<{ isPlaying: boolean; trackIndex: number | null }>({ isPlaying: false, trackIndex: null });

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
  
  const playTrack = async (trackIndex: number) => {
    if (playingState.isPlaying && playingState.trackIndex === trackIndex) {
      stopPlayback();
      return;
    }

    if (playingState.isPlaying) {
      stopPlayback();
    }
  
    await Tone.start();

    if (!midiData) return;
    const track = midiData.tracks[trackIndex];
    const synth = synths.current[trackIndex];
    if (!track || !synth) return;
    
    setPlayingState({ isPlaying: true, trackIndex: trackIndex });
  
    const now = Tone.now();
    const events: number[] = [];
    track.notes.forEach((note) => {
      const eventId = Tone.Transport.schedule((time) => {
        // Ensure synth is still valid and not disposed
        if (synth && !synth.disposed) {
          synth.triggerAttackRelease(note.name, note.duration, time, note.velocity);
        }
      }, note.time);
      events.push(eventId);
    });
  
    const totalDuration = track.notes.reduce((max, note) => Math.max(max, note.time + note.duration), 0);
    const stopEvent = Tone.Transport.scheduleOnce(() => {
      // Check ref to see if we should stop. This prevents race conditions.
      if (currentlyPlayingRef.current.isPlaying && currentlyPlayingRef.current.trackIndex === trackIndex) {
        stopPlayback();
      }
    }, totalDuration + 0.5); // Add a small buffer
    events.push(stopEvent);
    
    scheduledEvents.current = events;

    Tone.Transport.start(now);
  };

  const playAllTracks = async () => {
    if (playingState.isPlaying && playingState.trackIndex === -1) {
      stopPlayback();
      return;
    }

    if (playingState.isPlaying) {
      stopPlayback();
    }
  
    await Tone.start();
    if (!midiData) return;

    setPlayingState({ isPlaying: true, trackIndex: -1 });

    const now = Tone.now();
    let maxDuration = 0;
    const events: number[] = [];

    midiData.tracks.forEach((track, index) => {
      const synth = synths.current[index];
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

    const stopEvent = Tone.Transport.scheduleOnce(() => {
      if (currentlyPlayingRef.current.isPlaying && currentlyPlayingRef.current.trackIndex === -1) {
        stopPlayback();
      }
    }, maxDuration + 0.5);
    events.push(stopEvent);

    scheduledEvents.current = events;

    Tone.Transport.start(now);
  };


  useEffect(() => {
    if (formState.data) {
      stopPlayback(); // Stop any playback from previous file
      setMidiData(formState.data);
      setupSynths(formState.data.tracks);
      setSelectedTrackIndex(formState.data.melodyTrackIndex);
    }
    if (formState.error) {
      toast({
        variant: "destructive",
        title: "Oh no! Something went wrong.",
        description: formState.error,
      });
    }
  }, [formState, toast]);

  useEffect(() => {
    if (midiData && selectedTrackIndex !== null) {
      const selectedTrack = midiData.tracks[selectedTrackIndex];
      if (selectedTrack) {
        const code = generateEsp32Code(selectedTrack, gpioPin);
        setGeneratedCode(code);
      }
    }
  }, [midiData, selectedTrackIndex, gpioPin]);

  const handleDownload = () => {
    const blob = new Blob([generatedCode], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "MidiMelody.ino";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast({ title: "Success!", description: "Your code has been downloaded." });
  };
  
  const handleCopyToClipboard = () => {
    navigator.clipboard.writeText(generatedCode).then(() => {
      toast({ title: "Copied!", description: "Code copied to clipboard." });
    }, () => {
      toast({ variant: "destructive", title: "Failed", description: "Could not copy to clipboard." });
    });
  };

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
    startTransition(() => {
      formAction(formData);
    });
  };

  return (
    <div className="space-y-8">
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
    
      <Card className="w-full max-w-2xl mx-auto">
        <CardHeader>
          <CardTitle>1. Upload MIDI File</CardTitle>
          <CardDescription>Select a .mid file from your computer.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleFormSubmit}>
            <div className="flex flex-col sm:flex-row items-center gap-4">
              <Input id="midiFile" name="midiFile" type="file" accept=".mid, .midi, audio/midi" className="flex-grow" />
              <Button type="submit" disabled={isPending} className="w-full sm:w-auto">
                <UploadCloud className="mr-2" />
                Process MIDI
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {midiData && (
        <div className="grid lg:grid-cols-2 gap-8 animate-in fade-in-50 duration-500">
          <Card>
            <CardHeader>
              <CardTitle>2. Select a Track</CardTitle>
              <div className="flex justify-between items-center">
                <CardDescription>We've auto-selected the likely melody. You can choose another.</CardDescription>
                <Button onClick={playAllTracks} variant="outline" size="sm" >
                    {playingState.isPlaying && playingState.trackIndex === -1 ? <Square className="mr-2" /> : <Music className="mr-2" />}
                    {playingState.isPlaying && playingState.trackIndex === -1 ? 'Stop' : 'Play All'}
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              <RadioGroup value={String(selectedTrackIndex)} onValueChange={(val) => setSelectedTrackIndex(Number(val))}>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-[50px]"></TableHead>
                      <TableHead>Track</TableHead>
                      <TableHead>Instrument</TableHead>
                      <TableHead className="text-right">Notes</TableHead>
                      <TableHead className="w-[50px]"></TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {midiData.tracks.map((track, index) => (
                      <TableRow key={index} className={index === midiData.melodyTrackIndex ? "bg-primary/10" : ""}>
                        <TableCell>
                          <RadioGroupItem value={String(index)} id={`track-${index}`} />
                        </TableCell>
                        <TableCell>
                          <Label htmlFor={`track-${index}`} className="font-medium cursor-pointer">{track.name || `Track ${index + 1}`}</Label>
                        </TableCell>
                        <TableCell className="text-muted-foreground">{track.instrument}</TableCell>
                        <TableCell className="text-right">{track.notes.length}</TableCell>
                        <TableCell>
                           <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => playTrack(index)}
                              disabled={track.notes.length === 0}
                            >
                              {playingState.isPlaying && playingState.trackIndex === index ? <Square className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                              <span className="sr-only">Play track</span>
                            </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </RadioGroup>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>3. Get Your Code</CardTitle>
              <CardDescription>Download the generated Arduino code for your ESP32.</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                <div>
                  <Label htmlFor="gpioPin">Buzzer GPIO Pin</Label>
                  <Input 
                    id="gpioPin" 
                    type="number" 
                    value={gpioPin} 
                    onChange={(e) => setGpioPin(Number(e.target.value))}
                    min="0"
                    className="w-24 mt-1"
                  />
                </div>
                <div className="relative">
                  <pre className="bg-card-foreground/5 p-4 rounded-md overflow-x-auto h-80 text-sm font-code">
                    <code>{generatedCode}</code>
                  </pre>
                  <div className="absolute top-2 right-2 flex gap-2">
                    <Button variant="ghost" size="icon" onClick={handleCopyToClipboard}>
                      <Copy className="h-4 w-4" />
                      <span className="sr-only">Copy code</span>
                    </Button>
                  </div>
                </div>
              </div>
              <Button onClick={handleDownload} className="w-full mt-4" disabled={!generatedCode || generatedCode.startsWith("//")}>
                <Download className="mr-2" />
                Download .ino File
              </Button>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
