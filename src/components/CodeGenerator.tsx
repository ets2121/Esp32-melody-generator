
"use client";

import { useState, useEffect } from "react";
import { Download, Copy, SlidersHorizontal } from "lucide-react";
import { generateEsp32Code } from "@/lib/midi";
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
  selectedTrackIndex: number;
}

export default function CodeGenerator({ midiData, selectedTrackIndex }: CodeGeneratorProps) {
  const { toast } = useToast();
  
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
  );
}
