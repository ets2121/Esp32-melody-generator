
"use client";

import { useState, useEffect } from "react";
import { Download, Copy, SlidersHorizontal } from "lucide-react";
import type { MidiData, CodeGenerationOptions } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"

interface CodeGeneratorProps {
  midiData: MidiData;
  originalFileName: string | null;
  selectedTrackIndex: number;
  options: CodeGenerationOptions;
  onOptionChange: (options: CodeGenerationOptions) => void;
  gpioPin: number;
  onGpioPinChange: (pin: number) => void;
  generatorFn: (track: MidiData['tracks'][0], pin: number, options: CodeGenerationOptions, songTitle?: string | null) => string;
}

export default function CodeGenerator({ 
  midiData, 
  originalFileName,
  selectedTrackIndex,
  options,
  onOptionChange,
  gpioPin,
  onGpioPinChange,
  generatorFn
}: CodeGeneratorProps) {
  const { toast } = useToast();
  
  const [generatedCode, setGeneratedCode] = useState<string>("");

  useEffect(() => {
    if (midiData && selectedTrackIndex !== null) {
      const selectedTrack = midiData.tracks[selectedTrackIndex];
      const code = generatorFn(selectedTrack, gpioPin, options, originalFileName);
      setGeneratedCode(code);
    } else {
      setGeneratedCode("// Select a track to generate code.");
    }
  }, [midiData, selectedTrackIndex, options, gpioPin, generatorFn, originalFileName]);

  const handleDownload = () => {
    const prefix = originalFileName?.replace(/[^a-zA-Z0-9]/g, '_') || 'MidiMelody';
    const filename = `${prefix}.ino`;
    const blob = new Blob([generatedCode], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast({ title: "Success!", description: `Your code (${filename}) has been downloaded.` });
  };
  
  const handleCopyToClipboard = () => {
    navigator.clipboard.writeText(generatedCode).then(() => {
      toast({ title: "Copied!", description: "Code copied to clipboard." });
    }, () => {
      toast({ variant: "destructive", title: "Failed", description: "Could not copy to clipboard." });
    });
  };

  return (
    <Card className="flex-grow w-full max-w-4xl mx-auto">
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
                    onChange={(e) => onGpioPinChange(parseInt(e.target.value, 10) || 0)}
                    className="w-24"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Tempo</Label>
                  <Select
                    value={options.tempoMultiplier.toString()}
                    onValueChange={(val) => onOptionChange({...options, tempoMultiplier: parseFloat(val)})}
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
                    value={options.maxDutyCycle.toString()}
                    onValueChange={(val) => onOptionChange({...options, maxDutyCycle: parseInt(val, 10)})}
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
                <Switch id="dynamics" checked={options.useDynamics} onCheckedChange={(checked) => onOptionChange({...options, useDynamics: checked})} />
                <Label htmlFor="dynamics">Note Dynamics (Velocity)</Label>
              </div>
              <div className="flex items-center space-x-2">
                <Switch id="vibrato" checked={options.useVibrato} onCheckedChange={(checked) => onOptionChange({...options, useVibrato: checked})} />
                <Label htmlFor="vibrato">Vibrato Effect</Label>
              </div>
              <div>
                <Label className="mb-2 block">Fade Effect</Label>
                <RadioGroup
                  value={options.fadeEffect}
                  onValueChange={(value: CodeGenerationOptions['fadeEffect']) => onOptionChange({...options, fadeEffect: value})}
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
              {options.fadeEffect !== 'none' && (
                <div className="space-y-4 pl-2 pt-2 animate-in fade-in-50 grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="fadeDuration">Fade Duration (ms)</Label>
                    <Input
                      id="fadeDuration"
                      type="number"
                      value={options.fadeDuration}
                      onChange={(e) => onOptionChange({...options, fadeDuration: parseInt(e.target.value, 10) || 0})}
                      className="w-24"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="fadeSteps">Fade Steps</Label>
                    <Input
                      id="fadeSteps"
                      type="number"
                      value={options.fadeSteps}
                      onChange={(e) => onOptionChange({...options, fadeSteps: parseInt(e.target.value, 10) || 0})}
                      className="w-24"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="minDutyCycle">Min Duty to Stop</Label>
                    <Input
                      id="minDutyCycle"
                      type="number"
                      value={options.minDutyCycle}
                      onChange={(e) => onOptionChange({...options, minDutyCycle: parseInt(e.target.value, 10) || 0})}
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
  );
}
