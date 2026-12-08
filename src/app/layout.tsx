import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Tool Calling & MCP X-Ray | AI Agent Inspector",
  description:
    "Interactive educational explorer showing how LLM Function Calling and Model Context Protocol (MCP) work under the hood with LangGraph and Gemini.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="antialiased min-h-screen bg-zinc-950 text-zinc-100">
        {children}
      </body>
    </html>
  );
}
