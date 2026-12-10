"use client";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { useQuery } from "convex/react";
import { api } from "@/lib/convex-client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useAuthClient } from "@/hooks/use-auth-client";
import { BarChart3, ShieldCheck, Users, Search, Folder, FileText, BarChart3 as Analytics } from "lucide-react";

const navigationItems = [
  { href: "#features", label: "Features" },
  { href: "#platform", label: "Platform" },
  { href: "/public/projects", label: "Projects" },
  { href: "/services", label: "Services" },
  { href: "#how-it-works", label: "How It Works" },
  { href: "#about", label: "About" },
];

export default function HomePage() {
  const { isAuthenticated } = useAuthClient();
  const router = useRouter();
  const currentUser = useQuery(api.auth.getUserWithRole, {});

  useEffect(() => {
    if (isAuthenticated && currentUser) {
      if (currentUser.role === "citizen") {
        router.replace("/public/projects");
      } else {
        router.replace("/dashboard");
      }
    }
  }, [isAuthenticated, currentUser, router]);

  if (isAuthenticated) {
    return null;
  }

  return (
    <div className="flex flex-col min-h-screen">
      <header className="px-4 lg:px-6 h-14 flex items-center border-b">
        <Link href="/" className="flex items-center gap-2 px-2 py-2">
          <BarChart3 className="h-6 w-6 mr-2" />
          <span className="font-bold text-lg">Infrastructure Intelligence</span>
        </Link>
        <nav className="ml-auto flex gap-4 sm:gap-6">
          {navigationItems.map((item) => (
            <Link key={item.href} href={item.href} className="text-sm font-medium hover:underline underline-offset-4">
              {item.label}
            </Link>
          ))}
          <Link href="/auth/login">
            <Button variant="outline" size="sm">Login</Button>
          </Link>
          <Link href="/auth/signup">
            <Button size="sm">Sign Up</Button>
          </Link>
        </nav>
      </header>
      <main className="flex-1">
        <section className="w-full py-12 md:py-24 lg:py-32 xl:py-48 bg-gradient-to-b from-background to-muted/30">
          <div className="container px-4 md:px-6">
            <div className="flex flex-col items-center space-y-4 text-center">
              <h1 className="text-3xl font-bold tracking-tighter sm:text-4xl md:text-5xl lg:text-6xl">
                Knowledge-Driven Infrastructure Analysis
              </h1>
              <p className="mx-auto max-w-[700px] text-muted-foreground md:text-xl">
                Empowering stakeholders with evidence-based risk assessment, stakeholder insights, and project prioritization for sustainable infrastructure development.
              </p>
              <div className="flex gap-4">
                <Link href="/auth/signup">
                  <Button>
                    Get Started <Search className="ml-2 h-4 w-4" />
                  </Button>
                </Link>
                <Link href="/public/projects">
                  <Button variant="outline">Explore Projects</Button>
                </Link>
              </div>
            </div>
          </div>
        </section>

        <section id="platform" className="w-full py-12 md:py-24">
          <div className="container px-4 md:px-6">
            <div className="flex flex-col items-center space-y-4 text-center mb-12">
              <h2 className="text-3xl font-bold">Platform Capabilities</h2>
              <p className="mx-auto max-w-[700px] text-muted-foreground">
                A comprehensive stakeholder intelligence platform for infrastructure planning and risk management.
              </p>
            </div>
            <div className="grid gap-8 md:grid-cols-2 lg:grid-cols-3">
              {[
                {
                  title: "Risk Intelligence",
                  icon: ShieldCheck,
                  description: "Proactive identification and management of infrastructure risks with evidence traceability.",
                  features: ["Risk identification", "Evidence linkage", "Mitigation tracking"]
                },
                {
                  title: "Stakeholder Insights",
                  icon: Users,
                  description: "Multilingual citizen feedback analysis and sentiment monitoring for inclusive planning.",
                  features: ["Feedback aggregation", "Category classification", "Entity extraction"]
                },
                {
                  title: "Knowledge Graph",
                  icon: Search,
                  description: "Semantic exploration of projects, documents, and evidence through interconnected entities.",
                  features: ["Entity relationships", "Evidence traceability", "Impact mapping"]
                },
                {
                  title: "Project Management",
                  icon: Folder,
                  description: "End-to-end project lifecycle from planning through publication and risk assessment.",
                  features: ["Project creation", "Document management", "Publication workflow"]
                },
                {
                  title: "Document Analysis",
                  icon: FileText,
                  description: "Automated analysis of technical documents with entity extraction and categorization.",
                  features: ["Multi-format support", "Entity extraction", "Status tracking"]
                },
                {
                  title: "Analytics Dashboard",
                  icon: Analytics,
                  description: "Comprehensive metrics and insights for informed decision-making.",
                  features: ["Risk metrics", "Feedback analysis", "Project overview"]
                },
              ].map((feat) => (
                <div key={feat.title} className="bg-background p-6 rounded-lg border shadow-sm">
                  <div className="bg-primary/10 p-3 rounded-full w-16 h-16 flex items-center justify-center mb-4">
                    <feat.icon className="h-8 w-8 text-primary" />
                  </div>
                  <h3 className="text-xl font-bold mb-2">{feat.title}</h3>
                  <p className="text-muted-foreground mb-4">{feat.description}</p>
                  <ul className="text-sm text-muted-foreground space-y-1">
                    {feat.features.map((f) => (
                      <li key={f}>• {f}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="how-it-works" className="w-full py-12 md:py-24 lg:py-32 bg-muted/50">
          <div className="container px-4 md:px-6">
            <div className="flex flex-col items-center space-y-4 text-center mb-12">
              <h2 className="text-3xl font-bold">How It Works</h2>
              <p className="mx-auto max-w-[700px] text-muted-foreground">
                Our platform integrates multiple data sources and analysis methods to deliver comprehensive stakeholder intelligence.
              </p>
            </div>
            <div className="grid gap-8 md:grid-cols-4">
              {[
                { step: "1", title: "Data Ingestion", desc: "Upload documents and collect citizen feedback" },
                { step: "2", title: "Analysis", desc: "Extract entities, classify concerns, assess risks" },
                { step: "3", title: "Knowledge Building", desc: "Build interconnected knowledge graphs" },
                { step: "4", title: "Decision Support", desc: "Prioritize projects and manage mitigations" },
              ].map((item) => (
                <div key={item.step} className="flex flex-col items-center text-center">
                  <div className="w-12 h-12 rounded-full bg-primary text-primary-foreground flex items-center justify-center font-bold mb-4">
                    {item.step}
                  </div>
                  <h3 className="font-bold mb-2">{item.title}</h3>
                  <p className="text-muted-foreground text-sm">{item.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="about" className="w-full py-12 md:py-24 lg:py-32">
          <div className="container px-4 md:px-6 max-w-3xl">
            <div className="flex flex-col items-center space-y-4 text-center mb-12">
              <h2 className="text-3xl font-bold">About Us</h2>
            </div>
            <div className="bg-background p-6 rounded-lg border">
              <p className="text-muted-foreground mb-4">
                The Infrastructure Stakeholder Intelligence Platform provides a unified solution for managing infrastructure projects throughout their lifecycle. Our platform combines traditional project management with advanced stakeholder analysis and risk intelligence.
              </p>
              <p className="text-muted-foreground">
                Built for government agencies, infrastructure companies, and planning organizations that need to engage communities, manage risks, and ensure transparent decision-making.
              </p>
            </div>
          </div>
        </section>
      </main>
      <footer className="py-6 w-full shrink-0 border-t text-center text-sm text-muted-foreground">
        &copy; 2026 Infrastructure Stakeholder Intelligence Platform. All rights reserved.
      </footer>
    </div>
  );
}