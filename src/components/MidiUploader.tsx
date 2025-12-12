
"use client";

import { UploadCloud } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

interface MidiUploaderProps {
  isPending: boolean;
  handleFormSubmit: (event: React.FormEvent<HTMLFormElement>) => void;
}

export default function MidiUploader({ isPending, handleFormSubmit }: MidiUploaderProps) {
  return (
    <Card className="w-full max-w-4xl mx-auto">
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
  );
}
