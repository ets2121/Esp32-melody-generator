
"use client";

import { useState, useEffect } from "react";
import { Download, Copy, SlidersHorizontal, Users, Lightbulb } from "lucide-react";
import type { MidiData, CodeGenerationOptions, DuetCodeParts, Track } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Separator } from "./ui/separator";

interface DuetCodeGeneratorProps {
  midiData: MidiData;
  originalFileName: string | null;
  selectedTrackIndices: number[];
  options: [CodeGenerationOptions, CodeGenerationOptions];
  onOptionChange: (options: [CodeGenerationOptions, CodeGenerationOptions]) => void;
  generatorFn: (tracks: [Track, Track], options: [CodeGenerationOptions, CodeGenerationOptions], songTitle?: string | null) => DuetCodeParts;
}

const initialCodeParts: DuetCodeParts = {
  fullIno: "// Select two tracks to generate duet code.",
  mainIno: "// Select two tracks to generate duet code.",
  headerFile: "// Select two tracks to generate duet code.",
  melody1Array: "// Select two tracks to generate duet code.",
  melody2Array: "// Select two tracks to generate duet code.",
};

export default function DuetCodeGenerator({ 
  midiData,
  originalFileName, 
  selectedTrackIndices,
  options,
  onOptionChange,
  generatorFn
}: DuetCodeGeneratorProps) {
  const { toast } = useToast();
  
  const [generatedCode, setGeneratedCode] = useState<DuetCodeParts>(initialCodeParts);
  const [activeCodeViewTab, setActiveCodeViewTab] = useState<keyof DuetCodeParts>("fullIno");

  useEffect(() => {
    if (midiData && selectedTrackIndices.length === 2) {
      const tracks: [Track, Track] = [
        midiData.tracks[selectedTrackIndices[0]],
        midiData.tracks[selectedTrackIndices[1]]
      ];
      const code = generatorFn(tracks, options, originalFileName);
      setGeneratedCode(code);
    } else {
      setGeneratedCode(initialCodeParts);
    }
  }, [midiData, selectedTrackIndices, options, generatorFn, originalFileName]);

  const handleDownload = () => {
    let blob: Blob;
    let filename: string;
    const prefix = originalFileName?.replace(/[^a-zA-Z0-9]/g, '_') || 'MidiDuet';

    switch (activeCodeViewTab) {
      case 'mainIno':
        blob = new Blob([generatedCode.mainIno], { type: "text/plain" });
        filename = `${prefix}.ino`;
        break;
      case 'headerFile':
        blob = new Blob([generatedCode.headerFile], { type: "text/plain" });
        filename = `melody.h`;
        break;
      case 'melody1Array':
          blob = new Blob([generatedCode.melody1Array], { type: "text/plain" });
          filename = `${prefix}_melody1_array.txt`;
          break;
      case 'melody2Array':
        blob = new Blob([generatedCode.melody2Array], { type: "text/plain" });
        filename = `${prefix}_melody2_array.txt`;
        break;
      case 'fullIno':
      default:
        blob = new Blob([generatedCode.fullIno], { type: "text/plain" });
        filename = `${prefix}_Full.ino`;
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

  const handleOptionChange = (playerIndex: 0 | 1, newOptions: Partial<CodeGenerationOptions>) => {
    const newDuetOptions: [CodeGenerationOptions, CodeGenerationOptions] = [...options];
    newDuetOptions[playerIndex] = { ...newDuetOptions[playerIndex], ...newOptions };
    onOptionChange(newDuetOptions);
  }

  const isCodeAvailable = generatedCode.fullIno && !generatedCode.fullIno.startsWith("//");

  const track1Name = midiData.tracks[selectedTrackIndices[0]]?.name || `Track ${selectedTrackIndices[0] + 1}`;
  const track2Name = midiData.tracks[selectedTrackIndices[1]]?.name || `Track ${selectedTrackIndices[1] + 1}`;

  const renderOptionsUI = (playerIndex: 0 | 1) => {
    const currentOpts = options[playerIndex];
    
    return (
      <div className="space-y-6">
        <div>
          <h4 className="font-medium mb-3">Buzzer Options</h4>
          <div className="space-y-4 pl-4 border-l">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor={`gpioPin-${playerIndex}`}>Buzzer GPIO Pin</Label>
                <Input
                  id={`gpioPin-${playerIndex}`}
                  type="number"
                  value={currentOpts.gpioPin}
                  onChange={(e) => handleOptionChange(playerIndex, { gpioPin: parseInt(e.target.value, 10) || 0 })}
                  className="w-24"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Max Duty Cycle</Label>
                <Select
                  value={currentOpts.maxDutyCycle?.toString()}
                  onValueChange={(val) => handleOptionChange(playerIndex, { maxDutyCycle: parseInt(val, 10) })}
                >
                  <SelectTrigger className="w-[140px]">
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
              <Switch 
                id={`dynamics-${playerIndex}`} 
                checked={currentOpts.useDynamics} 
                onCheckedChange={(checked) => handleOptionChange(playerIndex, { useDynamics: checked })} 
              />
              <Label htmlFor={`dynamics-${playerIndex}`}>Note Dynamics (Velocity)</Label>
            </div>
          </div>
        </div>

        <div>
            <h4 className="font-medium mb-3 flex items-center"><Lightbulb className="mr-2 h-4 w-4 text-yellow-400"/>LED Spectrum Options</h4>
            <div className="space-y-4 pl-4 border-l">
                <div className="space-y-1.5">
                    <Label htmlFor={`ledPin-${playerIndex}`}>LED GPIO Pin</Label>
                    <Input
                    id={`ledPin-${playerIndex}`}
                    type="number"
                    value={currentOpts.ledPin}
                    onChange={(e) => handleOptionChange(playerIndex, { ledPin: parseInt(e.target.value, 10) || 0 })}
                    className="w-24"
                    />
                </div>
                <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                        <Label htmlFor={`ledMinFreq-${playerIndex}`}>Min Freq (Hz)</Label>
                        <Input
                            id={`ledMinFreq-${playerIndex}`}
                            type="number"
                            value={currentOpts.ledMinFreq}
                            onChange={(e) => handleOptionChange(playerIndex, { ledMinFreq: parseInt(e.target.value, 10) || 0 })}
                            className="w-24"
                        />
                    </div>
                    <div className="space-y-1.5">
                        <Label htmlFor={`ledMaxFreq-${playerIndex}`}>Max Freq (Hz)</Label>
                        <Input
                            id={`ledMaxFreq-${playerIndex}`}
                            type="number"
                            value={currentOpts.ledMaxFreq}
                            onChange={(e) => handleOptionChange(playerIndex, { ledMaxFreq: parseInt(e.target.value, 10) || 0 })}
                            className="w-24"
                        />
                    </div>
                    <div className="space-y-1.5">
                        <Label htmlFor={`ledMinBrightness-${playerIndex}`}>Min Brightness</Label>
                        <Input
                            id={`ledMinBrightness-${playerIndex}`}
                            type="number"
                            value={currentOpts.ledMinBrightness}
                            onChange={(e) => handleOptionChange(playerIndex, { ledMinBrightness: parseInt(e.target.value, 10) || 0 })}
                            className="w-24"
                        />
                    </div>
                    <div className="space-y-1.5">
                        <Label htmlFor={`ledMaxBrightness-${playerIndex}`}>Max Brightness</Label>
                        <Input
                            id={`ledMaxBrightness-${playerIndex}`}
                            type="number"
                            value={currentOpts.ledMaxBrightness}
                            onChange={(e) => handleOptionChange(playerIndex, { ledMaxBrightness: parseInt(e.target.value, 10) || 0 })}
                            className="w-24"
                        />
                    </div>
                </div>
            </div>
        </div>
      </div>
    );
  }

  return (
    <Card className="flex-grow w-full max-w-4xl mx-auto">
      <CardHeader>
        <CardTitle className="flex items-center"><Users className="mr-2"/>Duet Code Generator</CardTitle>
        <CardDescription>Get the non-blocking code for two simultaneous melodies with synchronized LEDs.</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="space-y-6">
            <div className="space-y-2">
                <h4 className="font-medium flex items-center">
                <SlidersHorizontal className="mr-2 h-4 w-4" />
                Player &amp; Code Options
                </h4>
                <div className="space-y-1.5 pl-2">
                    <Label>Tempo Multiplier (Both Players)</Label>
                    <Select
                        value={options[0].tempoMultiplier?.toString()}
                        onValueChange={(val) => {
                            const tempo = parseFloat(val);
                            handleOptionChange(0, { tempoMultiplier: tempo });
                            handleOptionChange(1, { tempoMultiplier: tempo });
                        }}
                    >
                        <SelectTrigger className="w-[140px]">
                            <SelectValue placeholder="Tempo" />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value="0.5">0.5x</SelectItem>
                            <SelectItem value="0.75">0.75x</SelectItem>
                            <SelectItem value="1">1.0x (Normal)</SelectItem>
                            <SelectItem value="1.25">1.25x</SelectItem>
                            <SelectItem value="1.5">1.5x</SelectItem>
                            <SelectItem value="2">2.0x</SelectItem>
                        </SelectContent>
                    </Select>
                </div>
            </div>

            <Accordion type="multiple" defaultValue={['item-1']} className="w-full">
              <AccordionItem value="item-1">
                <AccordionTrigger>Player 1 ({track1Name})</AccordionTrigger>
                <AccordionContent>
                  {renderOptionsUI(0)}
                </AccordionContent>
              </AccordionItem>
              <AccordionItem value="item-2">
                <AccordionTrigger>Player 2 ({track2Name})</AccordionTrigger>
                <AccordionContent>
                  {renderOptionsUI(1)}
                </AccordionContent>
              </AccordionItem>
            </Accordion>


            <Tabs value={activeCodeViewTab} onValueChange={(value) => setActiveCodeViewTab(value as keyof DuetCodeParts)} className="w-full">
                <TabsList className="grid w-full grid-cols-2 md:grid-cols-5 h-auto">
                <TabsTrigger value="fullIno">Full Sketch (.ino)</TabsTrigger>
                <TabsTrigger value="mainIno">Main Sketch</TabsTrigger>
                <TabsTrigger value="headerFile">Header (melody.h)</TabsTrigger>
                <TabsTrigger value="melody1Array">Melody 1 Array</TabsTrigger>
                <TabsTrigger value="melody2Array">Melody 2 Array</TabsTrigger>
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
                    <TabsContent value="melody1Array">
                        <pre className="bg-muted p-4 rounded-md overflow-x-auto h-80 text-sm font-mono">
                            <code>{generatedCode.melody1Array}</code>
                        </pre>
                    </TabsContent>
                    <TabsContent value="melody2Array">
                        <pre className="bg-muted p-4 rounded-md overflow-x-auto h-80 text-sm font-mono">
                            <code>{generatedCode.melody2Array}</code>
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
      </CardContent>
    </Card>
  );
}
