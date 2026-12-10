"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "@/lib/convex-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { useParams } from "next/navigation";
import { ArrowLeft, Send } from "lucide-react";

const LANGUAGES = [
  { code: "en", label: "English" },
  { code: "te", label: "Telugu (Native)" },
  { code: "te-Latn", label: "Telugu (Romanized)" },
  { code: "kn", label: "Kannada (Native)" },
  { code: "kn-Latn", label: "Kannada (Romanized)" },
];

export default function PublicFeedbackPage() {
  const params = useParams() as { projectId: string };
  const router = useRouter();

  const project = useQuery(api.projects.getPublishedProject, {
    projectId: params.projectId as any,
  });

  const submitFeedback = useMutation(api.citizen_feedback.submitPublicFeedback);

  const [content, setContent] = useState("");
  const [language, setLanguage] = useState("en");
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (!project) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <p>Project not found or not published.</p>
      </div>
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsSubmitting(true);

    try {
      await submitFeedback({
        projectId: params.projectId as any,
        content,
        language: language as any,
        source: "web",
      });

      router.push(`/public/${params.projectId}/feedback/thank-you`);
    } catch (err: any) {
      setError(err.message || "Failed to submit feedback");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-4">
        <Button variant="ghost" size="sm" onClick={() => router.back()}>
          <ArrowLeft className="h-4 w-4" />
          Back
        </Button>
        <h1 className="text-2xl font-bold">Submit Feedback</h1>
      </div>

      <form onSubmit={handleSubmit}>
        <Card>
          <CardHeader>
            <CardTitle>Feedback for: {project.name}</CardTitle>
            <CardDescription>Share your thoughts and concerns about this infrastructure project</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {error && <p className="text-sm text-destructive">{error}</p>}

            <div className="space-y-2">
              <Label htmlFor="content">Your Feedback</Label>
              <Textarea
                id="content"
                placeholder="Enter your feedback..."
                value={content}
                onChange={(e) => setContent(e.target.value)}
                rows={6}
                required
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="language">Language</Label>
              <select
                id="language"
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                className="w-full border rounded-md px-3 py-2 text-sm"
              >
                {LANGUAGES.map((lang) => (
                  <option key={lang.code} value={lang.code}>
                    {lang.label}
                  </option>
                ))}
              </select>
            </div>
          </CardContent>

          <CardFooter className="border-t pt-6">
            <Button type="submit" disabled={isSubmitting} className="w-full">
              <Send className="mr-2 h-4 w-4" />
              {isSubmitting ? "Submitting..." : "Submit Feedback"}
            </Button>
          </CardFooter>
        </Card>
      </form>
    </div>
  );
}