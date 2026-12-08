# Copy Counter

Copy Counter adds a number to the text on a pasted character or mount token. For example, a copy of `Witch` can become `Witch 1`. A copy of `Witch 1` uses `Witch` as the base text.

Open the **Copy Counter** action to change the settings for the room. Number sequences belong to the current scene. A GM must be connected for numbering to work.

- **Enable copy numbering** turns numbering on or off.
- **First gap** uses the first available number for the base text. For example, if the scene has `Witch 1` and `Witch 3`, the copy becomes `Witch 2`.
- **Continuous** starts at 1 for each base text and increases the number on each copy. This mode ignores existing token numbers.
- **Reset counters** starts all Continuous sequences in the current scene at 1. Existing labels stay the same.

The Owlbear Rodeo SDK reports new scene items. Copy Counter uses item metadata to identify a copy. The source token must be in an enabled scene long enough for Copy Counter to mark it before you copy it. Other operations that retain this metadata, such as Duplicate, can also trigger numbering.

## Install in Owlbear Rodeo

Add the [public manifest](https://ruslan-sh.github.io/owlbear-copy-counter/manifest.json) as a custom extension in your Owlbear Rodeo profile. Then enable **Copy Counter** in your room.

## Install for local use

1. Run `npm ci` to install the dependencies.
2. Run `npm run dev` to start the local server.
3. In your Owlbear Rodeo profile, add the extension with the manifest URL `http://localhost:5173/manifest.json`. If Vite uses a different port, use the port in its output.
4. Enable **Copy Counter** in your room and open a scene.

Run `npm test` to check the numbering behavior. Run `npm run build` to build the extension. To share the extension, serve the contents of `dist` at the root of an HTTPS static host and use its manifest URL. For a subdirectory, set the resource URLs in the manifest to their full HTTPS URLs before you build. Configure the host to allow requests from `https://www.owlbear.rodeo`.
