
"use client";

import { useState, useEffect } from "react";
import { Download, Copy, SlidersHorizontal, Wifi } from "lucide-react";
import type { MidiData, CodeGenerationOptions } from "@/lib/types";
import { Button } from "@/components/ui/button";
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
import { generateEsp32WebCode } from "@/lib/midi";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "./ui/card";

interface WebConfigGeneratorProps {
  midiData: MidiData;
  originalFileName: string | null;
  selectedTrackIndex: number;
  options: CodeGenerationOptions;
  onOptionChange: (options: CodeGenerationOptions) => void;
  gpioPin: number;
  onGpioPinChange: (pin: number) => void;
}

export default function WebConfigGenerator({ 
  midiData, 
  originalFileName,
  selectedTrackIndex,
  options,
  onOptionChange,
  gpioPin,
  onGpioPinChange,
}: WebConfigGeneratorProps) {
  const { toast } = useToast();
  
  const [generatedCode, setGeneratedCode] = useState<string>("// Select a track and provide Wi-Fi credentials to generate code.");

  useEffect(() => {
    if (midiData && selectedTrackIndex !== null && options.wifiSsid) {
      const selectedTrack = midiData.tracks[selectedTrackIndex];
      const code = generateEsp32WebCode(selectedTrack, gpioPin, options, originalFileName);
      setGeneratedCode(code);
    } else {
      setGeneratedCode("// Select a track and provide Wi-Fi credentials to generate code.");
    }
  }, [midiData, selectedTrackIndex, options, gpioPin, originalFileName]);

  const handleDownload = () => {
    const prefix = originalFileName?.replace(/[^a-zA-Z0-9]/g, '_') || 'MidiMelody';
    const filename = `${prefix}_WebConfig.ino`;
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

  const isCodeAvailable = generatedCode && !generatedCode.startsWith("//");

  return (
    <Tabs defaultValue="configuration" className="w-full">
        <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="configuration">Configuration</TabsTrigger>
            <TabsTrigger value="generated-code">Generated Code</TabsTrigger>
        </TabsList>
        <TabsContent value="configuration" className="mt-4 space-y-6">
            <Card>
                <CardHeader>
                    <CardTitle className="flex items-center"><Wifi className="mr-2"/>Wi-Fi Credentials</CardTitle>
                    <CardDescription>Enter the Wi-Fi credentials for your ESP32 to connect to.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                    <div className="space-y-1.5">
                        <Label htmlFor="wifi-ssid">Wi-Fi Name (SSID)</Label>
                        <Input 
                            id="wifi-ssid" 
                            placeholder="YourNetworkName" 
                            value={options.wifiSsid || ""}
                            onChange={(e) => onOptionChange({...options, wifiSsid: e.target.value})}
                        />
                    </div>
                    <div className="space-y-1.5">
                        <Label htmlFor="wifi-password">Wi-Fi Password</Label>
                        <Input 
                            id="wifi-password" 
                            type="password" 
                            placeholder="YourNetworkPassword"
                            value={options.wifiPassword || ""}
                            onChange={(e) => onOptionChange({...options, wifiPassword: e.target.value})}
                        />
                    </div>
                </CardContent>
            </Card>

            <Card>
                <CardHeader>
                    <CardTitle className="flex items-center"><SlidersHorizontal className="mr-2 h-4 w-4" /> Shared Buzzer & Code Options</CardTitle>
                    <CardDescription>These will be the default values saved on your ESP32.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                     <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                            <Label htmlFor="web-gpioPin">Buzzer GPIO Pin</Label>
                            <Input
                                id="web-gpioPin"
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
                        <Switch id="web-dynamics" checked={options.useDynamics} onCheckedChange={(checked) => onOptionChange({...options, useDynamics: checked})} />
                        <Label htmlFor="web-dynamics">Note Dynamics (Velocity)</Label>
                    </div>
                    <div className="flex items-center space-x-2">
                        <Switch id="web-vibrato" checked={options.useVibrato} onCheckedChange={(checked) => onOptionChange({...options, useVibrato: checked})} />
                        <Label htmlFor="web-vibrato">Vibrato Effect</Label>
                    </div>
                    <div>
                        <Label className="mb-2 block">Fade Effect</Label>
                        <RadioGroup
                        value={options.fadeEffect}
                        onValueChange={(value: CodeGenerationOptions['fadeEffect']) => onOptionChange({...options, fadeEffect: value})}
                        className="flex flex-wrap gap-x-4 gap-y-2"
                        >
                        <div className="flex items-center space-x-2">
                            <RadioGroupItem value="none" id="web-fade-none" />
                            <Label htmlFor="web-fade-none">None</Label>
                        </div>
                        <div className="flex items-center space-x-2">
                            <RadioGroupItem value="in" id="web-fade-in" />
                            <Label htmlFor="web-fade-in">In</Label>
                        </div>
                        <div className="flex items-center space-x-2">
                            <RadioGroupItem value="out" id="web-fade-out" />
                            <Label htmlFor="web-fade-out">Out</Label>
                        </div>
                        <div className="flex items-center space-x-2">
                            <RadioGroupItem value="both" id="web-fade-both" />
                            <Label htmlFor="web-fade-both">Both</Label>
                        </div>
                        </RadioGroup>
                    </div>
                    {options.fadeEffect !== 'none' && (
                        <div className="space-y-4 pl-2 pt-2 animate-in fade-in-50 grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div className="space-y-1.5">
                                <Label htmlFor="web-fadeDuration">Fade Duration (ms)</Label>
                                <Input
                                id="web-fadeDuration"
                                type="number"
                                value={options.fadeDuration}
                                onChange={(e) => onOptionChange({...options, fadeDuration: parseInt(e.target.value, 10) || 0})}
                                className="w-24"
                                />
                            </div>
                            <div className="space-y-1.5">
                                <Label htmlFor="web-fadeSteps">Fade Steps</Label>
                                <Input
                                id="web-fadeSteps"
                                type="number"
                                value={options.fadeSteps}
                                onChange={(e) => onOptionChange({...options, fadeSteps: parseInt(e.target.value, 10) || 0})}
                                className="w-24"
                                />
                            </div>
                            <div className="space-y-1.5">
                                <Label htmlFor="web-minDutyCycle">Min Duty to Stop</Label>
                                <Input
                                id="web-minDutyCycle"
                                type="number"
                                value={options.minDutyCycle}
                                onChange={(e) => onOptionChange({...options, minDutyCycle: parseInt(e.target.value, 10) || 0})}
                                className="w-24"
                                />
                            </div>
                        </div>
                    )}
                </CardContent>
            </Card>
        </TabsContent>
        <TabsContent value="generated-code" className="mt-4">
            <Card>
                <CardHeader>
                    <CardTitle>Generated Web Configurator Code</CardTitle>
                    <CardDescription>
                        This single file contains the web server, WebSocket logic, and melody data. 
                        Upload it to your ESP32. Once uploaded, connect to the same Wi-Fi, find the device's IP address in the Serial Monitor, and access it from your browser.
                    </CardDescription>
                </CardHeader>
                <CardContent>
                    <div className="relative">
                        <pre className="bg-muted p-4 rounded-md overflow-x-auto h-[500px] text-sm font-mono">
                            <code>{generatedCode}</code>
                        </pre>
                        <div className="absolute top-2 right-2 flex gap-2">
                            <Button variant="ghost" size="icon" onClick={handleCopyToClipboard} disabled={!isCodeAvailable}>
                            <Copy className="h-4 w-4" />
                            <span className="sr-only">Copy code</span>
                            </Button>
                        </div>
                    </div>
                    <Button onClick={handleDownload} className="w-full mt-4" disabled={!isCodeAvailable}>
                        <Download className="mr-2" />
                        Download .ino File
                    </Button>
                </CardContent>
            </Card>
        </TabsContent>
    </Tabs>
  );
}
