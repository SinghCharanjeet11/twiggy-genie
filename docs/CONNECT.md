# Connect Twiggy Genie to Claude

Order food from any Claude chat. You need a Claude account and a Twiggy account. There is nothing to install.

The same guide, with a 70-second video, is at [twiggy-genie-five-delta.vercel.app/guide](https://twiggy-genie-five-delta.vercel.app/guide).

## In Claude, step by step

1. **Get your token.** Log in to Twiggy and open **Profile > Assistants**. Choose **Create a token** and copy it. Keep the tab open: the token is shown only once.
2. **Add a connector.** Open [Claude's connectors page](https://claude.ai/customize/connectors). Choose **+ Add**, then **Add custom connector**.
3. **Paste Twiggy's address**, choose **Continue** and name it Twiggy:

   ```text
   https://twiggy-genie-five-delta.vercel.app/mcp
   ```

4. **Paste your token.** Set **Sign-in method** to **API key** and paste the token. Set **Send as** to **Authorization: Bearer**, then choose **Add**.
5. **Ask for food.** Start a new chat. If Twiggy is off, switch it on under **+ > Connectors**. Then try:

   > Use Twiggy to find me something spicy under ₹300 and show me a preview.

Claude may ask to use Twiggy's tools. Nothing is ordered until you have seen the preview and said yes. You can cancel until the kitchen starts cooking.

Claude's free plan allows one custom connector. On a Team or Enterprise plan, an owner may need to add it. These steps follow [Claude's help article](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp); its screens may change.

## In another app

**Claude Code**

```bash
claude mcp add --transport http twiggy https://twiggy-genie-five-delta.vercel.app/mcp \
  --header "Authorization: Bearer YOUR_TOKEN"
```

**Cursor**, in `~/.cursor/mcp.json`

```json
{
  "mcpServers": {
    "twiggy": {
      "url": "https://twiggy-genie-five-delta.vercel.app/mcp",
      "headers": { "Authorization": "Bearer YOUR_TOKEN" }
    }
  }
}
```

**Apps that only run local servers**, including Claude Desktop through its config file. This needs Node.js 18 or later.

1. In Claude Desktop, open **Settings > Developer > Edit Config**. The file is `%APPDATA%\Claude\claude_desktop_config.json` on Windows and `~/Library/Application Support/Claude/claude_desktop_config.json` on a Mac.
2. Add this. If the file already has an `mcpServers` section, add only the `twiggy` part to it.

   ```json
   {
     "mcpServers": {
       "twiggy": {
         "command": "npx",
         "args": [
           "-y",
           "mcp-remote",
           "https://twiggy-genie-five-delta.vercel.app/mcp",
           "--header",
           "Authorization:${TWIGGY_AUTH}"
         ],
         "env": { "TWIGGY_AUTH": "Bearer YOUR_TOKEN" }
       }
     }
   }
   ```

   Keep `Authorization:${TWIGGY_AUTH}` without a space. Claude Desktop on Windows breaks arguments that contain one.

3. Quit Claude Desktop completely and open it again.

## If something goes wrong

| Problem                            | What to do                                                                                                                              |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Can't connect, or not authorised   | The token was cut short or revoked. Create a new one, remove the connector and add it again. Check that the address ends in `/mcp`.     |
| Connected, but Claude ignores it   | Open **+ > Connectors** in the chat and check that Twiggy is on. Mention Twiggy by name.                                                |
| Lost token                         | It can't be shown again. Revoke it under **Profile > Assistants** and create another.                                                   |
| A dish is refused                  | It clashes with your diet or allergies, or the restaurant is closed or in another city. The rules are the same as in Twiggy's own chat. |
| Claude Desktop config does nothing | Check that `node --version` works, then look in `%APPDATA%\Claude\logs` or `~/Library/Logs/Claude`.                                     |

## Keep your token safe

Anyone with your token can order as you, so treat it like a password. To disconnect an assistant, choose **Revoke** under **Profile > Assistants**. Access stops straight away.
