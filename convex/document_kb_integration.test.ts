import { describe, it, expect } from "vitest";
import { extractEntitiesFromText } from "./document_kb_integration";

describe("extractEntitiesFromText - Location Detection", () => {
  it("extracts Indian city names from text", () => {
    const text = "The project is located in Bengaluru near the old bus stand.";
    const result = extractEntitiesFromText(text);

    expect(result.locations.length).toBeGreaterThan(0);
    expect(result.locations[0].name).toBe("Bengaluru");
  });

  it("extracts multiple city names", () => {
    const text = "Projects in Mysore, Hubli, and Belagavi face similar challenges.";
    const result = extractEntitiesFromText(text);

    const names = result.locations.map(l => l.name);
    expect(names).toContain("Mysore");
    expect(names).toContain("Hubli");
    expect(names).toContain("Belagavi");
  });

  it("extracts Ward, Zone, Sector references", () => {
    const text = "Ward 15 has concerns about the road project.";
    const result = extractEntitiesFromText(text);

    expect(result.locations.length).toBeGreaterThan(0);
    expect(result.locations[0].name).toBe("Ward 15");
  });

  it("extracts locations after prepositions", () => {
    const text = "The facility is at Mysore Road and near the railway station.";
    const result = extractEntitiesFromText(text);

    expect(result.locations.length).toBeGreaterThan(0);
  });
});

describe("extractEntitiesFromText - Stakeholder Detection", () => {
  it("extracts community and resident groups", () => {
    const text = "Residents and local community members have raised concerns.";
    const result = extractEntitiesFromText(text);

    const names = result.stakeholders.map(s => s.name);
    expect(names).toContain("Residents");
    expect(names.some(s => s.toLowerCase() === "community")).toBe(true);
  });

  it("extracts government authorities", () => {
    const text = "The Municipal Corporation and Revenue Department will approve the project.";
    const result = extractEntitiesFromText(text);

    const names = result.stakeholders.map(s => s.name);
    expect(names).toContain("Municipal");
    expect(names).toContain("Corporation");
    expect(names).toContain("Department");
  });

  it("extracts contractors and consultants", () => {
    const text = "The contractor XYZ Ltd and consulting firm ABC will handle implementation.";
    const result = extractEntitiesFromText(text);

    expect(result.stakeholders.some(s => s.name.toLowerCase() === "contractor")).toBe(true);
  });
});

describe("extractEntitiesFromText - Infrastructure Type Detection", () => {
  it("extracts road/highway infrastructure types", () => {
    const text = "The road construction and national highway project will improve connectivity.";
    const result = extractEntitiesFromText(text);

    expect(result.infrastructureTypes.some(i => i.type === "road_highway")).toBe(true);
  });

  it("extracts water supply infrastructure types", () => {
    const text = "A new pipeline and water treatment plant will be built.";
    const result = extractEntitiesFromText(text);

    expect(result.infrastructureTypes.some(i => i.type === "water_supply")).toBe(true);
  });

  it("extracts power transmission infrastructure types", () => {
    const text = "The transmission line and substation upgrades are scheduled.";
    const result = extractEntitiesFromText(text);

    expect(result.infrastructureTypes.some(i => i.type === "power_transmission")).toBe(true);
  });

  it("extracts railway infrastructure types", () => {
    const text = "The railway station and metro extension project.";
    const result = extractEntitiesFromText(text);

    expect(result.infrastructureTypes.some(i => i.type === "railway")).toBe(true);
  });

  it("extracts healthcare infrastructure types", () => {
    const text = "A new hospital building and clinic will be constructed.";
    const result = extractEntitiesFromText(text);

    expect(result.infrastructureTypes.some(i => i.type === "healthcare")).toBe(true);
  });

  it("extracts airport infrastructure types", () => {
    const text = "The airport runway expansion is planned.";
    const result = extractEntitiesFromText(text);

    expect(result.infrastructureTypes.some(i => i.type === "airport")).toBe(true);
  });

  it("extracts environmental infrastructure types", () => {
    const text = "Water quality and air pollution controls are required.";
    const result = extractEntitiesFromText(text);

    expect(result.infrastructureTypes.some(i => i.type === "water_quality")).toBe(true);
    expect(result.infrastructureTypes.some(i => i.type === "air_quality")).toBe(true);
  });

  it("extracts waste management infrastructure types", () => {
    const text = "Solid waste collection and landfill management will improve.";
    const result = extractEntitiesFromText(text);

    expect(result.infrastructureTypes.some(i => i.type === "waste")).toBe(true);
  });
});

describe("extractEntitiesFromText - Date Detection", () => {
  it("extracts ISO-style dates", () => {
    const text = "The project will complete by 15/06/2024.";
    const result = extractEntitiesFromText(text);

    expect(result.dates.some(d => d.value === "15/06/2024")).toBe(true);
  });

  it("extracts 4-digit years", () => {
    const text = "Construction started in 2020 and completed in 2023.";
    const result = extractEntitiesFromText(text);

    expect(result.dates.some(d => d.value === "2020")).toBe(true);
    expect(result.dates.some(d => d.value === "2023")).toBe(true);
  });

  it("extracts full month names with dates", () => {
    const text = "The project was approved in June 2023 and started in December 2023.";
    const result = extractEntitiesFromText(text);

    expect(result.dates.some(d => d.value === "2023")).toBe(true);
  });
});

describe("extractEntitiesFromText - Deduplication", () => {
  it("deduplicates location entities", () => {
    const text = "Bengaluru and Bengaluru are mentioned in the document. Also Bengaluru appears again.";
    const result = extractEntitiesFromText(text);

    const bengaluruCount = result.locations.filter(l => l.name === "Bengaluru").length;
    expect(bengaluruCount).toBe(1);
  });

  it("deduplicates infrastructure types", () => {
    const text = "Road construction and road paving projects are planned. The road network needs upgrade.";
    const result = extractEntitiesFromText(text);

    const roadCount = result.infrastructureTypes.filter(i => i.type === "road_highway").length;
    expect(roadCount).toBe(1);
  });
});

describe("extractEntitiesFromText - Edge Cases", () => {
  it("returns empty arrays for text with no recognizable entities", () => {
    const text = "This is a simple sentence with no entities.";
    const result = extractEntitiesFromText(text);

    expect(result.locations).toEqual([]);
    expect(result.stakeholders).toEqual([]);
    expect(result.infrastructureTypes).toEqual([]);
    expect(result.dates).toEqual([]);
  });

  it("handles mixed case text", () => {
    const text = "BENGALURU and bengaluru and Bengaluru are the same city.";
    const result = extractEntitiesFromText(text);

    expect(result.locations.length).toBeGreaterThan(0);
  });

  it("extracts from English infrastructure terms in Telugu context", () => {
    const text = "The transmission line and water pipeline projects are planned.";
    const result = extractEntitiesFromText(text);

    expect(result.infrastructureTypes.some(i => i.type === "power_transmission")).toBe(true);
    expect(result.infrastructureTypes.some(i => i.type === "water_supply")).toBe(true);
  });
});

describe("extractEntitiesFromText - Source Passage Tracking", () => {
  it("returns passage info for each entity", () => {
    const text = "Project in Bengaluru, Mysore";
    const result = extractEntitiesFromText(text);

    for (const loc of result.locations) {
      expect(loc.passageIndex).toBeDefined();
      expect(loc.passage).toBeDefined();
      expect(loc.passage).toContain(loc.name);
    }
  });

  it("tracks different chunks for different entities", () => {
    const chunks = [
      { documentId: "doc1", chunkIndex: 0, text: "Project in Bengaluru", extractionMethod: "pdf_extract" as const, extractedAt: Date.now(), documentVersion: 1, processingAttempt: 1 },
      { documentId: "doc1", chunkIndex: 1, text: "Stakeholder: Residents", extractionMethod: "pdf_extract" as const, extractedAt: Date.now(), documentVersion: 1, processingAttempt: 1 },
    ];

    // Extract from each chunk separately
    const result1 = extractEntitiesFromText(chunks[0].text);
    const result2 = extractEntitiesFromText(chunks[1].text);

    expect(result1.locations.length).toBe(1);
    expect(result1.locations[0].name).toBe("Bengaluru");

    expect(result2.stakeholders.length).toBe(1);
    expect(result2.stakeholders[0].name).toBe("Residents");
  });
});

describe("extractEntitiesFromText - Validation", () => {
  it("rejects empty strings", () => {
    const text = "The project has  and  issues.";
    const result = extractEntitiesFromText(text);
    // Should not have empty entity issues
    expect(result.locations.every(l => l.name.length > 0)).toBe(true);
  });
});

describe("extractEntitiesFromText - Multilingual Limitation", () => {
  it("does NOT extract Telugu keywords", () => {
    const text = "బంగారు గ్రామంలో పని జరుగుతుంది"; // Telugu text with no English keywords
    const result = extractEntitiesFromText(text);

    // Pattern-based extraction only works for English keywords
    expect(result.locations).toEqual([]);
    expect(result.stakeholders).toEqual([]);
  });

  it("does NOT extract Kannada keywords", () => {
    const text = "ಬೆಂಗಳೂರಿನ ಪ್ರಾಜೆಕ್ಟ್"; // Kannada text with no English keywords
    const result = extractEntitiesFromText(text);

    expect(result.locations).toEqual([]);
    expect(result.stakeholders).toEqual([]);
  });

  it("extracts English terms even in Indian language context", () => {
    const text = "బంగారు project in Bengaluru మల్లి గ్రామం";
    const result = extractEntitiesFromText(text);

    expect(result.locations.some(l => l.name === "Bengaluru")).toBe(true);
  });
});