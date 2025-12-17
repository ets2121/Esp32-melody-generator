
"use client";

import { useState, useEffect } from "react";
import { Download, Copy, SlidersHorizontal, Sparkles, Wifi } from "lucide-react";
import type { MidiData, CodeGenerationOptions, AdvancedCodeParts } from "@/lib/types";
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
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { generateAdvancedEsp32CodeWithHeader } from "@/lib/midi";
import WebConfigGenerator from "./WebConfigGenerator";


interface AdvancedCodeGeneratorProps {
  midiData: MidiData;
  originalFileName: string | null;
  selectedTrackIndex: number;
  options: CodeGenerationOptions;
  onOptionChange: (options: CodeGenerationOptions) => void;
  gpioPin: number;
  onGpioPinChange: (pin: number) => void;
}

const initialCodeParts: AdvancedCodeParts = {
  fullIno: "// Select a track to generate advanced code.",
  mainIno: "// Select a track to generate advanced code.",
  headerFile: "// Select a track to generate advanced code.",
  melodyArray: "// Select a track to generate advanced code.",
};

export default function AdvancedCodeGenerator({ 
  midiData, 
  originalFileName,
  selectedTrackIndex,
  options,
  onOptionChange,
  gpioPin,
  onGpioPinChange,
}: AdvancedCodeGeneratorProps) {
  const { toast } = useToast();
  
  const [generatedCode, setGeneratedCode] = useState<AdvancedCodeParts>(initialCodeParts);
  const [activeCodeViewTab, setActiveCodeViewTab] = useState<keyof AdvancedCodeParts>("fullIno");

  useEffect(() => {
    if (midiData && selectedTrackIndex !== null) {
      const selectedTrack = midiData.tracks[selectedTrackIndex];
      const code = generateAdvancedEsp32CodeWithHeader(selectedTrack, gpioPin, options, originalFileName);
      setGeneratedCode(code);
    } else {
      setGeneratedCode(initialCodeParts);
    }
  }, [midiData, selectedTrackIndex, options, gpioPin, originalFileName]);

  const handleDownload = () => {
    let blob: Blob;
    let filename: string;
    const prefix = originalFileName?.replace(/[^a-zA-Z0-9]/g, '_') || 'MidiMelody';

    switch (activeCodeViewTab) {
      case 'mainIno':
        blob = new Blob([generatedCode.mainIno], { type: "text/plain" });
        filename = `${prefix}_Advanced.ino`;
        break;
      case 'headerFile':
        blob = new Blob([generatedCode.headerFile], { type: "text/plain" });
        filename = "melody.h";
        break;
      case 'melodyArray':
          blob = new Blob([generatedCode.melodyArray], { type: "text/plain" });
          filename = `${prefix}_melody_array.txt`;
          break;
      case 'fullIno':
      default:
        blob = new Blob([generatedCode.fullIno], { type: "text/plain" });
        filename = `${prefix}_Advanced_Full.ino`;
        break;
    }

    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast({ title: "Success!", description: `Your file (${filename}) has been downloaded.` });
  };
  
  const handleCopyToClipboard = () => {
    const codeToCopy = generatedCode[activeCodeViewTab];
    navigator.clipboard.writeText(codeToCopy).then(() => {
      toast({ title: "Copied!", description: "Code copied to clipboard." });
    }, () => {
      toast({ variant: "destructive", title: "Failed", description: "Could not copy to clipboard." });
    });
  };

  const isCodeAvailable = generatedCode.fullIno && !generatedCode.fullIno.startsWith("//");

  return (
    <Card className="flex-grow w-full max-w-4xl mx-auto">
      <CardHeader>
        <div className="flex justify-between items-start">
            <div>
                <CardTitle className="flex items-center"><Sparkles className="mr-2 h-6 w-6 text-yellow-400"/> Advanced Tools</CardTitle>
                <CardDescription>Configure, customize, and download your ESP32 code or use other tools.</CardDescription>
            </div>
        </div>
      </CardHeader>
      <CardContent>
          <Tabs defaultValue="code-generator" className="w-full">
            <TabsList className="grid w-full grid-cols-2">
                <TabsTrigger value="code-generator">Advanced Code Generator</TabsTrigger>
                <TabsTrigger value="web-configurator">
                    <Wifi className="mr-2 h-4 w-4" />
                    Web Configurator
                </TabsTrigger>
            </TabsList>
            <TabsContent value="code-generator" className="mt-4">
                <div className="space-y-6">
                <div>
                    <h4 className="font-medium mb-3 flex items-center">
                    <SlidersHorizontal className="mr-2 h-4 w-4" />
                    Shared Buzzer & Code Options
                    </h4>
                    <div className="space-y-4 pl-2">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                        <Label htmlFor="adv-gpioPin">Buzzer GPIO Pin</Label>
                        <Input
                            id="adv-gpioPin"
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
                        <Switch id="adv-dynamics" checked={options.useDynamics} onCheckedChange={(checked) => onOptionChange({...options, useDynamics: checked})} />
                        <Label htmlFor="adv-dynamics">Note Dynamics (Velocity)</Label>
                    </div>
                    <div className="flex items-center space-x-2">
                        <Switch id="adv-vibrato" checked={options.useVibrato} onCheckedChange={(checked) => onOptionChange({...options, useVibrato: checked})} />
                        <Label htmlFor="adv-vibrato">Vibrato Effect</Label>
                    </div>
                    <div>
                        <Label className="mb-2 block">Fade Effect</Label>
                        <RadioGroup
                        value={options.fadeEffect}
                        onValueChange={(value: CodeGenerationOptions['fadeEffect']) => onOptionChange({...options, fadeEffect: value})}
                        className="flex flex-wrap gap-x-4 gap-y-2"
                        >
                        <div className="flex items-center space-x-2">
                            <RadioGroupItem value="none" id="adv-fade-none" />
                            <Label htmlFor="adv-fade-none">None</Label>
                        </div>
                        <div className="flex items-center space-x-2">
                            <RadioGroupItem value="in" id="adv-fade-in" />
                            <Label htmlFor="adv-fade-in">In</Label>
                        </div>
                        <div className="flex items-center space-x-2">
                            <RadioGroupItem value="out" id="adv-fade-out" />
                            <Label htmlFor="adv-fade-out">Out</Label>
                        </div>
                        <div className="flex items-center space-x-2">
                            <RadioGroupItem value="both" id="adv-fade-both" />
                            <Label htmlFor="adv-fade-both">Both</Label>
                        </div>
                        </RadioGroup>
                    </div>
                    {options.fadeEffect !== 'none' && (
                        <div className="space-y-4 pl-2 pt-2 animate-in fade-in-50 grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                            <Label htmlFor="adv-fadeDuration">Fade Duration (ms)</Label>
                            <Input
                            id="adv-fadeDuration"
                            type="number"
                            value={options.fadeDuration}
                            onChange={(e) => onOptionChange({...options, fadeDuration: parseInt(e.target.value, 10) || 0})}
                            className="w-24"
                            />
                        </div>
                        <div className="space-y-1.5">
                            <Label htmlFor="adv-fadeSteps">Fade Steps</Label>
                            <Input
                            id="adv-fadeSteps"
                            type="number"
                            value={options.fadeSteps}
                            onChange={(e) => onOptionChange({...options, fadeSteps: parseInt(e.target.value, 10) || 0})}
                            className="w-24"
                            />
                        </div>
                        <div className="space-y-1.5">
                            <Label htmlFor="adv-minDutyCycle">Min Duty to Stop</Label>
                            <Input
                            id="adv-minDutyCycle"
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

                <Tabs value={activeCodeViewTab} onValueChange={(value) => setActiveCodeViewTab(value as keyof AdvancedCodeParts)} className="w-full">
                    <TabsList className="grid w-full grid-cols-2 md:grid-cols-4 h-auto">
                    <TabsTrigger value="fullIno">Full Sketch (.ino)</TabsTrigger>
                    <TabsTrigger value="mainIno">Main Sketch</TabsTrigger>
                    <TabsTrigger value="headerFile">Header (melody.h)</TabsTrigger>
                    <TabsTrigger value="melodyArray">Melody Array</TabsTrigger>
                    </TabsList>
                    <div className="relative mt-2">
                    <TabsContent value="fullIno">
                        <pre className="bg-muted p-4 rounded-md overflow-x-auto h-80 text-sm font-mono">
                            <code>{generatedCode.fullIno}</code>
                        </pre>
                    </TabsContent>
                    <TabsContent value="mainIno">
                        <pre className="bg-muted p-4 rounded-md overflow-x-auto h-80 text-sm font-mono">
                            <code>{generatedCode.mainIno}</code>
                        </pre>
                    </TabsContent>
                    <TabsContent value="headerFile">
                        <pre className="bg-muted p-4 rounded-md overflow-x-auto h-80 text-sm font-mono">
                            <code>{generatedCode.headerFile}</code>
                        </pre>
                    </TabsContent>
                    <TabsContent value="melodyArray">
                        <pre className="bg-muted p-4 rounded-md overflow-x-auto h-80 text-sm font-mono">
                            <code>{generatedCode.melodyArray}</code>
                        </pre>
                    </TabsContent>
                    <div className="absolute top-2 right-2 flex gap-2">
                        <Button variant="ghost" size="icon" onClick={handleCopyToClipboard} disabled={!isCodeAvailable}>
                        <Copy className="h-4 w-4" />
                        <span className="sr-only">Copy code</span>
                        </Button>
                    </div>
                    </div>
                </Tabs>
                </div>
                <Button onClick={handleDownload} className="w-full mt-4" disabled={!isCodeAvailable}>
                <Download className="mr-2" />
                Download File
                </Button>
            </TabsContent>
            <TabsContent value="web-configurator" className="mt-4">
                <WebConfigGenerator
                    midiData={midiData}
                    originalFileName={originalFileName}
                    selectedTrackIndex={selectedTrackIndex}
                    options={options}
                    onOptionChange={onOptionChange}
                    gpioPin={gpioPin}
                    onGpioPinChange={onGpioPinChange}
                />
            </TabsContent>
          </Tabs>
      </CardContent>
    </Card>
  );
}
