# Identity artwork

Used by the approved Issue #10 UI. All player placeholders use the same neutral masked portrait, independently of private role assignment. User-uploaded avatars take precedence.

- `council-hall.jpg`: reused existing Avalon concept background, copied from the earlier voting UI asset; original retained.
- `identity-atlas.jpg`: generated with the built-in imagegen tool using the approved identity design board as reference. Four equal tiles: Merlin, Percival, Loyal Servant, sealed envelope. Converted to JPEG and resized to 1024 px for the Mini Program package. No text is baked into the asset.
- `masked-avatar.jpg`: generated with the built-in imagegen tool; resized to 192 px JPEG. Neutral cloth mask and hood, no faction or role insignia.

Atlas prompt:

> Create production artwork for the approved Avalon UI reference, NOT another UI mockup. One square image containing exactly FOUR EQUAL square tiles in a precise 2x2 grid, each occupies exactly one quadrant with no gutters, no frames, no text, no UI, no phones. These quadrants will be displayed individually using CSS background-position. Match reference painterly realistic medieval fantasy art and warm parchment/navy/gold tones. TOP LEFT: Merlin, elderly white-bearded wizard in navy cloak, ornate gold staff at right, head and upper torso centered, candlelit stone arch backdrop. TOP RIGHT: Percival, young clean-shaven blond knight in silver armor with navy cloak, head and upper torso centered, castle backdrop. BOTTOM LEFT: loyal servant of Arthur, dark-haired bearded honorable knight with burgundy cape and silver armor, head and upper torso centered, castle backdrop. All three portraits have fully visible heads with breathing room, face in upper center and fade into warm cream parchment toward bottom. BOTTOM RIGHT: large closed antique parchment envelope, front view, red wax seal embossed with tiny crown at flap center, resting on darker warm parchment surface, envelope completely visible with generous margin, dramatic soft candlelight. NO lettering anywhere. Do not include any pixels from the reference's phone chrome, players or UI. Output is a clean coherent four-tile illustration atlas ready for use as a game asset.

Avatar prompt:

> A single square production avatar illustration for a medieval Avalon tabletop game. Neutral anonymous adventurer wearing a weathered charcoal hood and a simple dark cloth mask covering nose and mouth, only calm eyes visible, shoulders and head centered with comfortable margins for circular crop. Gender ambiguous, no weapons, no magic, no crown, no insignia, no faction colors, no role identifiers. Painterly realistic dark fantasy, warm antique gold rim lighting, muted brown and stone gray palette, soft blurred candlelit castle backdrop. Premium illustrated playing-card art. No text, no border, no UI. This identical image will be used for all players who have not chosen an avatar, independent of their secret role.

The atlas is displayed through clipped native Image components rather than remote CSS backgrounds. Other roles retain the functional identity card with a generic heraldic illustration; no new role portraits were commissioned for this change.
