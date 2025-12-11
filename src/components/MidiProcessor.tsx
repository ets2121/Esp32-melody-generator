"use client";

import { useState, useTransition, useEffect, useActionState, useRef } from "react";
import { UploadCloud, Download, Loader2, Copy, Play, Square, Music, SlidersHorizontal, Settings } from "lucide-react";
import { parseMidiFile } from "@/app/actions";
import { generateEsp32Code } from "@/lib/midi";
import type { MidiData, Track, CodeGenerationOptions } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import * as Tone from "tone";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";

const initialState: { data: MidiData | null; error: string | null } = {
  data: null,
  error: null,
};

const defaultPins = [25, 26, 33, 32, 27, 14, 12, 13];

export default function MidiProcessor() {
  const [formState, formAction] = useActionState(parseMidiFile, initialState);
  const [isPending, startTransition] = useTransition();
  const { toast } = useToast();

  const [midiData, setMidiData] = useState<MidiData | null>(null);
  const [selectedTrackIndices, setSelectedTrackIndices] = useState<number[]>([]);
  const [trackPins, setTrackPins] = useState<number[]>([]);
  const [generatedCode, setGeneratedCode] = useState<string>("");
  
  const [codeOptions, setCodeOptions] = useState<CodeGenerationOptions>({
    useVibrato: false,
    useFade: false,
    useDynamics: true,
  });

  const [playingState, setPlayingState] = useState<{ isPlaying: boolean; trackIndex: number | null | 'all' | 'selected' }>({ isPlaying: false, trackIndex: null });
  const synths = useRef<Tone.PolySynth[]>([]);
  const scheduledEvents = useRef<number[]>([]);
  const currentlyPlayingRef = useRef(playingState);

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
  
  const playTracks = async (trackIndices: number[], playIdentifier: number | 'all' | 'selected') => {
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
      setSelectedTrackIndices([formState.data.melodyTrackIndex]); // Default to selecting the auto-detected melody track
      setTrackPins(formState.data.tracks.map((_, i) => defaultPins[i % defaultPins.length]));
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
    if (midiData && selectedTrackIndices.length > 0) {
      const selectedTracks = selectedTrackIndices.map(i => midiData.tracks[i]);
      const selectedPins = selectedTrackIndices.map(i => trackPins[i]);
      const code = generateEsp32Code(selectedTracks, selectedPins, codeOptions);
      setGeneratedCode(code);
    } else {
      setGeneratedCode("// Select one or more tracks and assign GPIO pins to generate code.");
    }
  }, [midiData, selectedTrackIndices, codeOptions, trackPins]);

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
    setSelectedTrackIndices([]);
    setTrackPins([]);
    startTransition(() => {
      formAction(formData);
    });
  };
  
  const handleTrackSelection = (index: number, checked: boolean) => {
    setSelectedTrackIndices(prev => {
      if (checked) {
        return [...prev, index].sort((a,b) => a - b);
      } else {
        return prev.filter(i => i !== index);
      }
    });
  };

  const handlePinChange = (index: number, pin: string) => {
    const newPins = [...trackPins];
    newPins[index] = parseInt(pin, 10) || 0;
    setTrackPins(newPins);
  }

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
    
      <Card className="w-full max-w-5xl mx-auto">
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
        <div className="grid lg:grid-cols-5 gap-8 animate-in fade-in-50 duration-500 max-w-5xl mx-auto">
          <Card className="lg:col-span-3">
            <CardHeader>
              <CardTitle>2. Select Tracks & Assign Pins</CardTitle>
              <div className="flex flex-wrap gap-2 justify-between items-center">
                <CardDescription>Choose tracks and set their GPIO pins.</CardDescription>
                <div className="flex gap-2">
                   <Button onClick={() => playTracks(selectedTrackIndices, 'selected')} variant="outline" size="sm" disabled={selectedTrackIndices.length === 0}>
                       {playingState.isPlaying && playingState.trackIndex === 'selected' ? <Square className="mr-2" /> : <Play className="mr-2" />}
                       {playingState.isPlaying && playingState.trackIndex === 'selected' ? 'Stop' : 'Play Selected'}
                   </Button>
                   <Button onClick={() => playTracks(midiData.tracks.map((_, i) => i), 'all')} variant="outline" size="sm" >
                       {playingState.isPlaying && playingState.trackIndex === 'all' ? <Square className="mr-2" /> : <Music className="mr-2" />}
                       {playingState.isPlaying && playingState.trackIndex === 'all' ? 'Stop' : 'Play All'}
                   </Button>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-[40px]"></TableHead>
                      <TableHead>Track</TableHead>
                      <TableHead>Instrument</TableHead>
                      <TableHead className="w-[100px] text-center">GPIO Pin</TableHead>
                      <TableHead className="text-right">Notes</TableHead>
                      <TableHead className="w-[50px] text-right">Play</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {midiData.tracks.map((track, index) => (
                      <TableRow key={index} data-state={selectedTrackIndices.includes(index) ? 'selected' : ''}>
                        <TableCell>
                          <Checkbox
                            id={`track-${index}`}
                            checked={selectedTrackIndices.includes(index)}
                            onCheckedChange={(checked) => handleTrackSelection(index, !!checked)}
                            aria-label={`Select track ${index + 1}`}
                          />
                        </TableCell>
                        <TableCell>
                          <Label htmlFor={`track-${index}`} className="font-medium cursor-pointer">{track.name || `Track ${index + 1}`}</Label>
                          {index === midiData.melodyTrackIndex && (
                            <span className="ml-2 text-xs text-primary font-semibold">(Melody)</span>
                          )}
                        </TableCell>
                        <TableCell className="text-muted-foreground">{track.instrument}</TableCell>
                        <TableCell>
                          <Input
                            type="number"
                            className="h-8 w-20 text-center"
                            value={trackPins[index] || ''}
                            onChange={(e) => handlePinChange(index, e.target.value)}
                            aria-label={`GPIO Pin for track ${index + 1}`}
                            />
                        </TableCell>
                        <TableCell className="text-right">{track.notes.length}</TableCell>
                        <TableCell className="text-right">
                           <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => playTracks([index], index)}
                              disabled={track.notes.length === 0}
                            >
                              {playingState.isPlaying && playingState.trackIndex === index ? <Square className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                              <span className="sr-only">Play track {index+1}</span>
                            </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>

          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle>3. Get Your Code</CardTitle>
              <CardDescription>Download the generated Arduino code.</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-6">
                 <div>
                  <h4 className="font-medium mb-3 flex items-center">
                    <Settings className="mr-2 h-4 w-4" />
                    Code Generation Options
                  </h4>
                  <div className="space-y-3 pl-2">
                    <div className="flex items-center space-x-2">
                      <Switch id="dynamics" checked={codeOptions.useDynamics} onCheckedChange={(checked) => setCodeOptions(o => ({...o, useDynamics: checked}))} />
                      <Label htmlFor="dynamics">Note Dynamics (Velocity)</Label>
                    </div>
                    <div className="flex items-center space-x-2">
                      <Switch id="vibrato" checked={codeOptions.useVibrato} onCheckedChange={(checked) => setCodeOptions(o => ({...o, useVibrato: checked}))} />
                      <Label htmlFor="vibrato">Vibrato Effect</Label>
                    </div>
                     <div className="flex items-center space-x-2">
                      <Switch id="fade" checked={codeOptions.useFade} onCheckedChange={(checked) => setCodeOptions(o => ({...o, useFade: checked}))} />
                      <Label htmlFor="fade">Fade In/Out</Label>
                    </div>
                  </div>
                </div>

                <div className="relative">
                  <pre className="bg-muted/10 p-4 rounded-md overflow-x-auto h-80 text-sm font-code">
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
