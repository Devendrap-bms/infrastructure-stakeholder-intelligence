"use client";
import { useEffect, useState } from "react";
import { useRouter, useParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CheckCircle } from "lucide-react";

export default function ThankYouPage() {
  const router = useRouter();
  const params = useParams() as { projectId: string };
  const [showCheck, setShowCheck] = useState(false);

  useEffect(() => {
    setShowCheck(true);
  }, []);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle className="text-center space-y-2">
            <div className="flex justify-center">
              <CheckCircle className={`h-16 w-16 text-green-500 transition-all ${showCheck ? 'scale-100 opacity-100' : 'scale-0 opacity-0'}`} />
            </div>
            Thank You for Your Feedback
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-center">
          <p className="text-muted-foreground">
            Your feedback has been successfully submitted. Thank you for contributing to this infrastructure project.
          </p>
          <p className="text-sm text-muted-foreground">
            Reference ID: {params.projectId?.slice(0, 8)}...
          </p>
        </CardContent>
      </Card>
      <div className="absolute top-4 right-4">
        <Button variant="ghost" onClick={() => router.push("/")}>
          Home
        </Button>
      </div>
    </div>
  );
}