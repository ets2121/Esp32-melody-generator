"use client";

import { useState, useTransition, useEffect, useActionState } from "react";
import { UploadCloud, Download, Loader2, Copy } from "lucide-react";
import { parseMidiFile } from "@/app/actions";
import { generateEsp32Code } from "@/lib/midi";
import type { MidiData } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";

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

  useEffect(() => {
    if (formState.data) {
      setMidiData(formState.data);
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
    startTransition(() => {
      formAction(new FormData(event.currentTarget));
    });
  };

  return (
    <div className="space-y-8">
      <Card className="w-full max-w-2xl mx-auto">
        <CardHeader>
          <CardTitle>1. Upload MIDI File</CardTitle>
          <CardDescription>Select a .mid file from your computer.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleFormSubmit}>
            <div className="flex flex-col sm:flex-row items-center gap-4">
              <Input id="midiFile" name="midiFile" type="file" accept=".mid, .midi, audio/midi" required className="flex-grow" />
              <Button type="submit" disabled={isPending} className="w-full sm:w-auto">
                {isPending ? <Loader2 className="animate-spin mr-2" /> : <UploadCloud className="mr-2" />}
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
              <CardDescription>We've auto-selected the likely melody. You can choose another.</CardDescription>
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
