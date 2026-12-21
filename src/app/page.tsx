export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center gap-4 px-6 py-24">
      <p className="text-sm font-medium tracking-wide text-orange-600 uppercase">Twiggy Genie</p>
      <h1 className="text-4xl font-semibold tracking-tight">
        Tell Genie what you feel like eating.
      </h1>
      <p className="text-lg text-neutral-600 dark:text-neutral-400">
        The chat is being built. The Twiggy API and MCP server come first, so ordering works the
        same way here and from Claude Desktop, Cursor or any other MCP client.
      </p>
    </main>
  );
}
