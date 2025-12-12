
"use client";

import { Music, Play, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import type { MidiData } from "@/lib/types";

interface TrackSelectorProps {
  midiData: MidiData;
  selectedTrackIndex: number | null;
  onTrackSelect: (index: number) => void;
  playingState: { isPlaying: boolean; trackIndex: number | null | 'all' };
  onPlay: (trackIndices: number[], playIdentifier: number | 'all') => void;
}

export default function TrackSelector({
  midiData,
  selectedTrackIndex,
  onTrackSelect,
  playingState,
  onPlay,
}: TrackSelectorProps) {
  return (
    <Card className="flex-grow w-full max-w-4xl mx-auto">
      <CardHeader>
        <CardTitle>2. Select a Track</CardTitle>
        <div className="flex flex-wrap gap-2 justify-between items-center">
          <CardDescription>Choose a track to generate code for.</CardDescription>
          <div className="flex gap-2">
            <Button onClick={() => onPlay(midiData.tracks.map((_, i) => i), 'all')} variant="outline" size="sm">
              {playingState.isPlaying && playingState.trackIndex === 'all' ? <Square className="mr-2" /> : <Music className="mr-2" />}
              {playingState.isPlaying && playingState.trackIndex === 'all' ? 'Stop' : 'Play All'}
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <RadioGroup value={selectedTrackIndex?.toString()} onValueChange={(val) => onTrackSelect(Number(val))}>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-[40px]"></TableHead>
                  <TableHead className="w-[50px] text-center">Play</TableHead>
                  <TableHead>Track</TableHead>
                  <TableHead>Instrument</TableHead>
                  <TableHead className="text-right">Notes</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {midiData.tracks.map((track, index) => (
                  track.notes.length > 0 &&
                  <TableRow key={index} data-state={selectedTrackIndex === index ? 'selected' : ''}>
                    <TableCell>
                      <RadioGroupItem value={index.toString()} id={`track-${index}`} aria-label={`Select track ${index + 1}`} />
                    </TableCell>
                    <TableCell className="text-center">
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => onPlay([index], index)}
                      >
                        {playingState.isPlaying && playingState.trackIndex === index ? <Square className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                        <span className="sr-only">Play track {index + 1}</span>
                      </Button>
                    </TableCell>
                    <TableCell>
                      <Label htmlFor={`track-${index}`} className="font-medium cursor-pointer">{track.name || `Track ${index + 1}`}</Label>
                      {index === midiData.melodyTrackIndex && (
                        <span className="ml-2 text-xs text-primary font-semibold">(Melody)</span>
                      )}
                    </TableCell>
                    <TableCell className="text-muted-foreground">{track.instrument}</TableCell>
                    <TableCell className="text-right">{track.notes.length}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </RadioGroup>
      </CardContent>
    </Card>
  );
}
