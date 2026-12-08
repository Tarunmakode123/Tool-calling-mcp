import { tool } from "@langchain/core/tools";
import { z } from "zod";

// Simple in-memory note store for demonstrating stateful tool calls
const sessionNotes: Array<{ id: number; title: string; content: string; createdAt: string }> = [];

/**
 * Safely evaluates basic math expressions without using arbitrary eval().
 */
export function evaluateMathExpression(expression: string): number {
  const sanitized = expression.replace(/\s+/g, "");
  if (!/^[0-9+\-*/().%^]+$/.test(sanitized)) {
    throw new Error("Expression contains unsupported characters. Use numbers and + - * / ( ) % ^ only.");
  }
  const jsExpr = sanitized.replace(/\^/g, "**");
  // eslint-disable-next-line no-new-func
  const fn = new Function(`"use strict"; return (${jsExpr});`);
  const result = fn();
  if (typeof result !== "number" || !Number.isFinite(result)) {
    throw new Error("Expression did not evaluate to a finite number.");
  }
  return result;
}

export const calculatorTool = tool(
  async ({ expression }) => {
    const result = evaluateMathExpression(expression);
    return JSON.stringify({
      expression,
      result,
      note: "Computed deterministically by the backend calculator tool.",
    });
  },
  {
    name: "calculator",
    description:
      "Evaluate mathematical expressions accurately (supports +, -, *, /, ^, %, and parentheses). Always use this instead of doing mental math.",
    schema: z.object({
      expression: z.string().describe("Math expression to evaluate, e.g. '(45 * 89) + 120'"),
    }),
  }
);

export const textAnalyzerTool = tool(
  async ({ text }) => {
    const words = text.trim().split(/\s+/).filter(Boolean);
    const sentences = text.split(/[.!?]+/).filter((s) => s.trim().length > 0);
    const freq: Record<string, number> = {};
    for (const w of words) {
      const clean = w.toLowerCase().replace(/[^a-z0-9]/g, "");
      if (clean.length > 2) {
        freq[clean] = (freq[clean] || 0) + 1;
      }
    }
    const topKeywords = Object.entries(freq)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([word, count]) => ({ word, count }));

    return JSON.stringify({
      wordCount: words.length,
      characterCount: text.length,
      sentenceCount: sentences.length,
      estimatedReadingTimeSeconds: Math.max(1, Math.round((words.length / 200) * 60)),
      topKeywords,
    });
  },
  {
    name: "text_analyzer",
    description:
      "Analyze a piece of text to return word count, character count, sentence count, reading time, and top keywords.",
    schema: z.object({
      text: z.string().describe("The text to analyze"),
    }),
  }
);

export const weatherTool = tool(
  async ({ city }) => {
    const normalized = city.trim().toLowerCase();
    const presets: Record<string, { tempC: number; condition: string; humidity: number }> = {
      mumbai: { tempC: 31, condition: "Humid & Partly Cloudy", humidity: 78 },
      london: { tempC: 12, condition: "Overcast with Light Rain", humidity: 84 },
      tokyo: { tempC: 19, condition: "Clear Sky", humidity: 55 },
      "new york": { tempC: 16, condition: "Breezy & Sunny", humidity: 48 },
      bangalore: { tempC: 25, condition: "Pleasant & Clear", humidity: 60 },
    };
    const match = presets[normalized] ?? {
      tempC: 22 + (normalized.length % 10),
      condition: "Partly Cloudy (Simulated)",
      humidity: 50 + (normalized.length % 30),
    };
    return JSON.stringify({
      city,
      ...match,
      tempF: Math.round((match.tempC * 9) / 5 + 32),
      source: "Simulated Weather Tool (no external API key required)",
    });
  },
  {
    name: "get_weather",
    description: "Get the current weather conditions and temperature for a given city.",
    schema: z.object({
      city: z.string().describe("City name, e.g. 'Mumbai', 'London', 'Tokyo'"),
    }),
  }
);

export const unitConverterTool = tool(
  async ({ value, fromUnit, toUnit }) => {
    const from = fromUnit.toLowerCase();
    const to = toUnit.toLowerCase();
    let converted: number | null = null;

    if (from === to) converted = value;
    // Temperature
    else if (from === "c" && to === "f") converted = (value * 9) / 5 + 32;
    else if (from === "f" && to === "c") converted = ((value - 32) * 5) / 9;
    else if (from === "c" && to === "k") converted = value + 273.15;
    else if (from === "k" && to === "c") converted = value - 273.15;
    // Length
    else if (from === "km" && to === "mi") converted = value * 0.621371;
    else if (from === "mi" && to === "km") converted = value / 0.621371;
    else if (from === "m" && to === "ft") converted = value * 3.28084;
    else if (from === "ft" && to === "m") converted = value / 3.28084;
    // Weight
    else if (from === "kg" && to === "lb") converted = value * 2.20462;
    else if (from === "lb" && to === "kg") converted = value / 2.20462;

    if (converted === null) {
      return JSON.stringify({
        error: `Unsupported conversion from '${fromUnit}' to '${toUnit}'. Supported: c/f/k, km/mi, m/ft, kg/lb.`,
      });
    }

    return JSON.stringify({
      input: `${value} ${fromUnit}`,
      output: `${Number(converted.toFixed(4))} ${toUnit}`,
      convertedValue: Number(converted.toFixed(4)),
    });
  },
  {
    name: "unit_converter",
    description:
      "Convert numeric values between units: temperature (c, f, k), length (km, mi, m, ft), or weight (kg, lb).",
    schema: z.object({
      value: z.number().describe("Numeric value to convert"),
      fromUnit: z.string().describe("Source unit (e.g. 'c', 'km', 'kg')"),
      toUnit: z.string().describe("Target unit (e.g. 'f', 'mi', 'lb')"),
    }),
  }
);

export const notesManagerTool = tool(
  async ({ action, title, content }) => {
    if (action === "list") {
      return JSON.stringify({ count: sessionNotes.length, notes: sessionNotes });
    }
    if (action === "clear") {
      sessionNotes.length = 0;
      return JSON.stringify({ status: "All notes cleared." });
    }
    if (action === "save") {
      const note = {
        id: sessionNotes.length + 1,
        title: title || `Note #${sessionNotes.length + 1}`,
        content: content || "",
        createdAt: new Date().toISOString(),
      };
      sessionNotes.push(note);
      return JSON.stringify({ status: "Saved note successfully.", note });
    }
    return JSON.stringify({ error: "Unknown action. Use 'save', 'list', or 'clear'." });
  },
  {
    name: "notes_manager",
    description: "Save, list, or clear quick scratchpad notes in the backend session.",
    schema: z.object({
      action: z.enum(["save", "list", "clear"]).describe("Action to perform on notes"),
      title: z.string().optional().describe("Title of the note (required for 'save')"),
      content: z.string().optional().describe("Body content of the note (required for 'save')"),
    }),
  }
);

export const directTools = [
  calculatorTool,
  textAnalyzerTool,
  weatherTool,
  unitConverterTool,
  notesManagerTool,
];
