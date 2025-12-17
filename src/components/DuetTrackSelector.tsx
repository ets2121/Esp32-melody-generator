
"use client";

import { Music, Play, Square, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Checkbox } from "@/components/ui/checkbox";
import type { MidiData } from "@/lib/types";
import { useToast } from "@/hooks/use-toast";


interface DuetTrackSelectorProps {
  midiData: MidiData;
  selectedTrackIndices: number[];
  onTrackSelect: (indices: number[]) => void;
  playingState: { isPlaying: boolean; trackIndex: string | number | null | 'all' };
  onPlay: (trackIndices: number[], playIdentifier: string | number | 'all') => void;
}

export default function DuetTrackSelector({
  midiData,
  selectedTrackIndices,
  onTrackSelect,
  playingState,
  onPlay,
}: DuetTrackSelectorProps) {

  const { toast } = useToast();

  const handleTrackSelect = (index: number, checked: boolean) => {
    let newSelection = [...selectedTrackIndices];
    if (checked) {
        if (newSelection.length < 2) {
            newSelection.push(index);
        } else {
            toast({
                variant: "destructive",
                title: "Maximum Tracks Selected",
                description: "You can only select up to 2 tracks for Duet Mode.",
            });
            return; // prevent checking
        }
    } else {
        newSelection = newSelection.filter(i => i !== index);
    }
    onTrackSelect(newSelection);
  }

  const playIdentifier = selectedTrackIndices.length > 0 ? `duet-${selectedTrackIndices.join('-')}` : 'duet-none';

  return (
    <Card className="flex-grow w-full max-w-4xl mx-auto">
      <CardHeader>
        <CardTitle className="flex items-center"><Users className="mr-2"/>Select Two Tracks for the Duet</CardTitle>
        <div className="flex flex-wrap gap-2 justify-between items-center">
          <CardDescription>Choose the two tracks you want to play simultaneously.</CardDescription>
          <div className="flex gap-2">
            <Button 
                onClick={() => onPlay(selectedTrackIndices, playIdentifier)} 
                variant="outline" 
                size="sm"
                disabled={selectedTrackIndices.length === 0}
            >
              {playingState.isPlaying && playingState.trackIndex === playIdentifier ? <Square className="mr-2" /> : <Play className="mr-2" />}
              {playingState.isPlaying && playingState.trackIndex === playIdentifier ? 'Stop' : `Play Selected (${selectedTrackIndices.length})`}
            </Button>
            <Button onClick={() => onPlay(midiData.tracks.map((_, i) => i), 'all')} variant="outline" size="sm">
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
                  <TableHead className="w-[50px] text-center">Play</TableHead>
                  <TableHead>Track</TableHead>
                  <TableHead>Instrument</TableHead>
                  <TableHead className="text-right">Notes</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {midiData.tracks.map((track, index) => (
                  track.notes.length > 0 &&
                  <TableRow key={index} data-state={selectedTrackIndices.includes(index) ? 'selected' : ''}>
                    <TableCell>
                      <Checkbox
                        id={`duet-track-${index}`}
                        checked={selectedTrackIndices.includes(index)}
                        onCheckedChange={(checked) => handleTrackSelect(index, !!checked)}
                        aria-label={`Select track ${index + 1}`}
                        disabled={selectedTrackIndices.length >= 2 && !selectedTrackIndices.includes(index)}
                      />
                    </TableCell>
                    <TableCell className="text-center">
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={(e) => {
                          e.stopPropagation();
                          onPlay([index], index);
                        }}
                        aria-label={`Play track ${track.name || index + 1}`}
                      >
                        {playingState.isPlaying && playingState.trackIndex === index ? (
                          <Square className="h-4 w-4" />
                        ) : (
                          <Play className="h-4 w-4" />
                        )}
                      </Button>
                    </TableCell>
                    <TableCell>
                      <label htmlFor={`duet-track-${index}`} className="font-medium cursor-pointer">{track.name || `Track ${index + 1}`}</label>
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
      </CardContent>
    </Card>
  );
}
