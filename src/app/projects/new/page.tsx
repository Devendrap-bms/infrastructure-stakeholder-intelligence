"use client";
import { useRouter } from "next/navigation";
import { useState, useEffect } from "react";
import { useQuery } from "convex/react";
import { useMutation } from "convex/react";
import { api } from "@/lib/convex-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { ArrowLeft, Save } from "lucide-react";

export default function CreateProjectPage() {
  const router = useRouter();

  // Get current user role
  const currentUser = useQuery(api.auth.getUserWithRole, {});
  const role = currentUser?.role as string | undefined;
  const isCitizen = role === "citizen";
  const isAuthorized = role === "admin" || role === "project_manager";

  // Redirect unauthorized users
  useEffect(() => {
    if (!currentUser) return;
    if (isCitizen) {
      router.push("/dashboard");
    } else if (!isAuthorized) {
      router.push("/dashboard");
    }
  }, [isCitizen, isAuthorized, currentUser, router]);

  // Show loading for unauthorized users
  if (!currentUser || isCitizen || !isAuthorized) {
    return (
      <div className="space-y-6">
        <div className="flex items-center gap-4">
          <Button variant="ghost" size="sm" onClick={() => router.back()}>
            <ArrowLeft className="h-4 w-4" />
            Back
          </Button>
          <h1 className="text-2xl font-bold">Create Project</h1>
        </div>
        <Card>
          <CardContent className="p-6">
            <p className="text-center text-muted-foreground">
              Loading...
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  const createProject = useMutation(api.projects.createProject);

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [locationLat, setLocationLat] = useState("12.9716");
  const [locationLng, setLocationLng] = useState("77.5946");
  const [locationAddress, setLocationAddress] = useState("");
  const [startDate, setStartDate] = useState(Date.now().toString());
  const [expectedEndDate, setExpectedEndDate] = useState("");

  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsSubmitting(true);

    try {
      const projectId = await createProject({
        name,
        description,
        location: {
          lat: parseFloat(locationLat),
          lng: parseFloat(locationLng),
          address: locationAddress || undefined,
        },
        startDate: parseInt(startDate),
        expectedEndDate: expectedEndDate ? parseInt(expectedEndDate) : null,
      });

      router.push(`/projects/${projectId}`);
    } catch (err: any) {
      setError(err.message || "Failed to create project");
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
        <h1 className="text-2xl font-bold">Create Project</h1>
      </div>

      <form onSubmit={handleSubmit}>
        <Card>
          <CardHeader>
            <CardTitle>Project Details</CardTitle>
            <CardDescription>Enter the basic information for your infrastructure project</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {error && <p className="text-sm text-destructive">{error}</p>}

            <div className="space-y-2">
              <Label htmlFor="name">Project Name</Label>
              <Input
                id="name"
                placeholder="Enter project name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="description">Description</Label>
              <Textarea
                id="description"
                placeholder="Enter project description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={4}
                required
              />
            </div>

            <div className="space-y-2">
              <Label>Location</Label>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <Label htmlFor="locationLat">Latitude</Label>
                  <Input
                    id="locationLat"
                    type="number"
                    step="0.0001"
                    value={locationLat}
                    onChange={(e) => setLocationLat(e.target.value)}
                    required
                  />
                </div>
                <div>
                  <Label htmlFor="locationLng">Longitude</Label>
                  <Input
                    id="locationLng"
                    type="number"
                    step="0.0001"
                    value={locationLng}
                    onChange={(e) => setLocationLng(e.target.value)}
                    required
                  />
                </div>
                <div>
                  <Label htmlFor="locationAddress">Address</Label>
                  <Input
                    id="locationAddress"
                    placeholder="Optional address"
                    value={locationAddress}
                    onChange={(e) => setLocationAddress(e.target.value)}
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="startDate">Start Date</Label>
                <Input
                  id="startDate"
                  type="number"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  placeholder="Timestamp in milliseconds"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="expectedEndDate">Expected End Date</Label>
                <Input
                  id="expectedEndDate"
                  type="number"
                  value={expectedEndDate}
                  onChange={(e) => setExpectedEndDate(e.target.value)}
                  placeholder="Timestamp in milliseconds (optional)"
                />
              </div>
            </div>
          </CardContent>

          <CardFooter className="border-t pt-6">
            <Button type="submit" disabled={isSubmitting} className="w-full">
              <Save className="mr-2 h-4 w-4" />
              {isSubmitting ? "Creating..." : "Create Project"}
            </Button>
          </CardFooter>
        </Card>
      </form>
    </div>
  );
}