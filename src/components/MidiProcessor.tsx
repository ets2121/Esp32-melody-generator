"use client";

import { useState, useTransition, useEffect, useActionState, useRef } from "react";
import { UploadCloud, Download, Loader2, Copy, Play, Square, Music, SlidersHorizontal } from "lucide-react";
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
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"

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
  const [gpioPin, setGpioPin] = useState<number>(25);
  const [generatedCode, setGeneratedCode] = useState<string>("");
  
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

  const [playingState, setPlayingState] = useState<{ isPlaying: boolean; trackIndex: number | null | 'all' }>({ isPlaying: false, trackIndex: null });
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
  
  const playTracks = async (trackIndices: number[], playIdentifier: number | 'all') => {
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
      const code = generateEsp32Code(selectedTrack, gpioPin, codeOptions);
      setGeneratedCode(code);
    } else {
      setGeneratedCode("// Select a track to generate code.");
    }
  }, [midiData, selectedTrackIndex, codeOptions, gpioPin]);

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
    setSelectedTrackIndex(null);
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
    
      <Card className="w-full mx-auto">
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
        <div className="flex flex-col lg:flex-row gap-8 animate-in fade-in-50 duration-500 w-full mx-auto">
          <Card className="flex-grow lg:flex-shrink-0 lg:basis-3/5">
            <CardHeader>
              <CardTitle>2. Select a Track</CardTitle>
              <div className="flex flex-wrap gap-2 justify-between items-center">
                 <CardDescription>Choose a track to generate code for.</CardDescription>
                <div className="flex gap-2">
                   <Button onClick={() => playTracks(midiData.tracks.map((_, i) => i), 'all')} variant="outline" size="sm" >
                       {playingState.isPlaying && playingState.trackIndex === 'all' ? <Square className="mr-2" /> : <Music className="mr-2" />}
                       {playingState.isPlaying && playingState.trackIndex === 'all' ? 'Stop' : 'Play All'}
                   </Button>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <RadioGroup value={selectedTrackIndex?.toString()} onValueChange={(val) => setSelectedTrackIndex(Number(val))}>
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-[40px]"></TableHead>
                        <TableHead>Track</TableHead>
                        <TableHead>Instrument</TableHead>
                        <TableHead className="text-right">Notes</TableHead>
                        <TableHead className="w-[50px] text-right">Play</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {midiData.tracks.map((track, index) => (
                        <TableRow key={index} data-state={selectedTrackIndex === index ? 'selected' : ''}>
                          <TableCell>
                            <RadioGroupItem value={index.toString()} id={`track-${index}`} aria-label={`Select track ${index + 1}`} />
                          </TableCell>
                          <TableCell>
                            <Label htmlFor={`track-${index}`} className="font-medium cursor-pointer">{track.name || `Track ${index + 1}`}</Label>
                            {index === midiData.melodyTrackIndex && (
                              <span className="ml-2 text-xs text-primary font-semibold">(Melody)</span>
                            )}
                          </TableCell>
                          <TableCell className="text-muted-foreground">{track.instrument}</TableCell>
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
              </RadioGroup>
            </CardContent>
          </Card>

          <Card className="flex-grow lg:flex-shrink-0 lg:basis-2/5">
            <CardHeader>
              <CardTitle>3. Get Your Code</CardTitle>
              <CardDescription>Configure and download the generated Arduino code.</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-6">
                <div>
                   <h4 className="font-medium mb-3 flex items-center">
                    <SlidersHorizontal className="mr-2 h-4 w-4" />
                    Buzzer & Code Options
                  </h4>
                   <div className="space-y-4 pl-2">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                          <Label htmlFor="gpioPin">Buzzer GPIO Pin</Label>
                          <Input
                            id="gpioPin"
                            type="number"
                            value={gpioPin}
                            onChange={(e) => setGpioPin(parseInt(e.target.value, 10) || 0)}
                            className="w-24"
                          />
                        </div>
                         <div className="space-y-1.5">
                          <Label>Tempo</Label>
                           <Select 
                            value={codeOptions.tempoMultiplier.toString()}
                            onValueChange={(val) => setCodeOptions(o => ({...o, tempoMultiplier: parseFloat(val)}))}
                          >
                            <SelectTrigger className="w-[120px]">
                              <SelectValue placeholder="Tempo" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="0.5">0.5x</SelectItem>
                              <SelectItem value="0.75">0.75x</SelectItem>
                              <SelectItem value="1">Normal</SelectItem>
                              <SelectItem value="1.25">1.25x</SelectItem>
                              <SelectItem value="1.5">1.5x</SelectItem>
                               <SelectItem value="2">2.0x</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                         <div className="space-y-1.5">
                          <Label>Max Duty Cycle</Label>
                           <Select 
                            value={codeOptions.maxDutyCycle.toString()}
                            onValueChange={(val) => setCodeOptions(o => ({...o, maxDutyCycle: parseInt(val, 10)}))}
                          >
                            <SelectTrigger className="w-[120px]">
                              <SelectValue placeholder="Duty Cycle" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="32">32 (Quiet)</SelectItem>
                              <SelectItem value="64">64</SelectItem>
                              <SelectItem value="128">128 (Default)</SelectItem>
                              <SelectItem value="192">192</SelectItem>
                              <SelectItem value="255">255 (Loudest)</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                      </div>
                      <div className="flex items-center space-x-2 pt-2">
                        <Switch id="dynamics" checked={codeOptions.useDynamics} onCheckedChange={(checked) => setCodeOptions(o => ({...o, useDynamics: checked}))} />
                        <Label htmlFor="dynamics">Note Dynamics (Velocity)</Label>
                      </div>
                      <div className="flex items-center space-x-2">
                        <Switch id="vibrato" checked={codeOptions.useVibrato} onCheckedChange={(checked) => setCodeOptions(o => ({...o, useVibrato: checked}))} />
                        <Label htmlFor="vibrato">Vibrato Effect</Label>
                      </div>
                      <div>
                        <Label className="mb-2 block">Fade Effect</Label>
                        <RadioGroup 
                          value={codeOptions.fadeEffect} 
                          onValueChange={(value: CodeGenerationOptions['fadeEffect']) => setCodeOptions(o => ({...o, fadeEffect: value}))}
                          className="flex flex-wrap gap-x-4 gap-y-2"
                        >
                          <div className="flex items-center space-x-2">
                            <RadioGroupItem value="none" id="fade-none" />
                            <Label htmlFor="fade-none">None</Label>
                          </div>
                          <div className="flex items-center space-x-2">
                            <RadioGroupItem value="in" id="fade-in" />
                            <Label htmlFor="fade-in">In</Label>
                          </div>
                          <div className="flex items-center space-x-2">
                            <RadioGroupItem value="out" id="fade-out" />
                            <Label htmlFor="fade-out">Out</Label>
                          </div>
                          <div className="flex items-center space-x-2">
                            <RadioGroupItem value="both" id="fade-both" />
                            <Label htmlFor="fade-both">Both</Label>
                          </div>
                        </RadioGroup>
                      </div>
                      {codeOptions.fadeEffect !== 'none' && (
                        <div className="space-y-4 pl-2 pt-2 animate-in fade-in-50 grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <div className="space-y-1.5">
                            <Label htmlFor="fadeDuration">Fade Duration (ms)</Label>
                            <Input
                              id="fadeDuration"
                              type="number"
                              value={codeOptions.fadeDuration}
                              onChange={(e) => setCodeOptions(o => ({...o, fadeDuration: parseInt(e.target.value, 10) || 0}))}
                              className="w-24"
                            />
                          </div>
                          <div className="space-y-1.5">
                            <Label htmlFor="fadeSteps">Fade Steps</Label>
                            <Input
                              id="fadeSteps"
                              type="number"
                              value={codeOptions.fadeSteps}
                              onChange={(e) => setCodeOptions(o => ({...o, fadeSteps: parseInt(e.target.value, 10) || 0}))}
                              className="w-24"
                            />
                          </div>
                           <div className="space-y-1.5">
                            <Label htmlFor="minDutyCycle">Min Duty to Stop</Label>
                            <Input
                              id="minDutyCycle"
                              type="number"
                              value={codeOptions.minDutyCycle}
                              onChange={(e) => setCodeOptions(o => ({...o, minDutyCycle: parseInt(e.target.value, 10) || 0}))}
                              className="w-24"
                            />
                          </div>
                        </div>
                      )}
                   </div>
                </div>

                <div className="relative">
                  <pre className="bg-muted p-4 rounded-md overflow-x-auto h-80 text-sm font-mono">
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
