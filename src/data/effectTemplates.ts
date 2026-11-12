export interface EffectTemplate {
  id: string;
  name: string;
  name_vn: string;
  thumbnailUrl: string;
  prompt: string;
  promptPortrait?: string;
  promptFullBody?: string;
  bgDescription?: string;
  category?: 'lighting-effect';
}

export const effectTemplates: EffectTemplate[] = [
  {
    id: 'effect-indoor-lighting',
    name: 'indoor Lighting',
    name_vn: 'Ánh sáng trong phòng',
    thumbnailUrl: 'https://canvasvietnam.com/images/effect1.jpg',
    category: 'lighting-effect',
    prompt: `
**ROLE: Professional Photo Colorist & Lighting Retoucher.**
**TASK:** Apply a realistic INDOOR WARM LIGHTING EFFECT to the uploaded photograph while keeping the original background and subject 100% intact.
**CRITICAL CONSTRAINT - DO NOT CHANGE THE BACKGROUND:**
- You MUST strictly preserve the exact original background, walls, architecture, furniture, street, plants, props, and environment from the input image.
- DO NOT replace the background. DO NOT cut out the subject into a new scene. DO NOT add or remove background structures or objects.
- Keep the subject(s)' face, identity, expression, hairstyle, pose, clothing, and all foreground/background objects 100% unchanged in geometry and position.
**LIGHTING EFFECT INSTRUCTIONS:**
1. Relight the existing photograph with: "Window light soft glow, natural daylight streaming through, soft highlights on hair and clothes, gentle shadows. Curtain diffused light, warm and intimate indoor mood. Lamp warm glow, cozy golden highlights on hair, face and outfit, evening atmosphere. Candlelight intimacy, golden flickering glow on face, subtle warm reflections on clothes and the original background, romantic vintage vibe."
2. Harmonize the warm indoor illumination, highlights, color temperature, and soft shadows naturally across both the subject and the original background so the result looks like a single, photorealistic photograph.
    `.trim(),
  },
  {
    id: 'effect-gold-hour',
    name: 'Gold hour lighting',
    name_vn: 'Giả nắng giờ vàng',
    thumbnailUrl: 'https://canvasvietnam.com/images/effect2.jpg',
    category: 'lighting-effect',
    prompt: `
**ROLE: Professional Photo Colorist & Lighting Retoucher.**
**TASK:** Apply a realistic GOLDEN HOUR SUNLIGHT EFFECT to the uploaded photograph while keeping the original background and subject 100% intact.
**CRITICAL CONSTRAINT - DO NOT CHANGE THE BACKGROUND:**
- You MUST strictly preserve the exact original background, architecture, walls, street, nature, props, and environment from the input image.
- DO NOT replace the background. DO NOT cut out the subject into a new location. DO NOT invent new buildings, roads, or scenery.
- Keep the subject(s)' face, identity, expression, hairstyle, pose, clothing, and all foreground/background objects 100% unchanged in geometry and position.
**LIGHTING EFFECT INSTRUCTIONS:**
1. Relight the existing scene with: "Golden hour backlighting with warm golden-amber tones, soft glowing rim light outlining hair, shoulders, clothing, and contours of the subject. Gentle lens flare and warm sunbeams streaming across the original background, enhancing the dreamy romantic mood, while natural warm highlights and soft shadows fall across the existing environment."
2. Harmonize the golden hour sunlight, rim lighting, and warm color grading seamlessly across the subject and the original background while preserving all original scene details.
    `.trim(),
  },
  {
    id: 'effect-fog',
    name: 'Fog',
    name_vn: 'Sương mù',
    thumbnailUrl: 'https://canvasvietnam.com/images/effect3.jpg',
    category: 'lighting-effect',
    prompt: `
**ROLE: Professional Photo Editor & Atmospheric Retoucher.**
**TASK:** Add a realistic ATMOSPHERIC FOG AND MIST EFFECT to the uploaded photograph while keeping the original background composition and subject intact.
**CRITICAL CONSTRAINT - DO NOT REPLACE THE BACKGROUND:**
- You MUST preserve the original background environment, structures, and layout from the input image—do NOT replace it with a different location or new scenery.
- Keep the subject(s)' face, identity, expression, hairstyle, pose, clothing, and foreground props 100% sharp and unchanged.
**ATMOSPHERIC EFFECT INSTRUCTIONS:**
1. Infuse the existing scene with: "Layers of thick, dreamy atmospheric fog and ethereal mist rolling through the original background and surroundings. The mist softly diffuses and veils the distant parts of the original background with a cinematic white-gray atmospheric haze, while the main subject(s) and foreground remain sharp, clear, and untouched in detail. Hyper-cinematic, highly atmospheric, soft diffused lighting."
2. Ensure realistic depth-based fog blending over the existing background without altering the identity or structure of the original scene.
    `.trim(),
  },
  {
    id: 'effect-snow',
    name: 'Snow',
    name_vn: 'Tuyết rơi',
    thumbnailUrl: 'https://canvasvietnam.com/images/effect4.jpg',
    category: 'lighting-effect',
    prompt: `
**ROLE: Professional Photo Editor & Weather Effect Retoucher.**
**TASK:** Add a realistic FALLING SNOW EFFECT to the uploaded photograph while keeping the original background and subject 100% intact.
**CRITICAL CONSTRAINT - DO NOT CHANGE THE BACKGROUND:**
- You MUST strictly preserve the exact original background, architecture, walls, street, trees, props, and environment from the input image.
- DO NOT replace the background with a different winter landscape. Keep the exact original location and structures.
- Keep the subject(s)' face, identity, expression, hairstyle, pose, clothing, and all foreground/background objects 100% unchanged.
**WEATHER & LIGHTING EFFECT INSTRUCTIONS:**
1. Overlay and integrate into the existing scene: "Snowfall effect with soft white snowflakes gently falling through the air at varying depths (some softly out-of-focus in the foreground, some fine flakes in the mid-ground and over the original background), delicate frost and light snow particles resting naturally on hair, shoulders, and surfaces of the original environment. Subtle cool winter ambient light tones with soft diffused illumination, creating a serene, romantic winter atmosphere."
2. Blend the falling snow and winter color grading naturally across the original subject and original background.
    `.trim(),
  },
  {
    id: 'effect-window-shadow',
    name: 'Indoor Window Shadow',
    name_vn: 'Ánh sáng qua cửa sổ',
    thumbnailUrl: 'https://canvasvietnam.com/images/effect5.jpg',
    category: 'lighting-effect',
    prompt: `
**ROLE: Professional Photo Colorist & Lighting Retoucher.**
**TASK:** Apply a realistic WINDOW BLINDS SUNLIGHT & SHADOW EFFECT to the uploaded photograph while keeping the original background and subject 100% intact.
**CRITICAL CONSTRAINT - DO NOT CHANGE THE BACKGROUND:**
- You MUST strictly preserve the exact original background, walls, architecture, props, and environment from the input image.
- DO NOT replace the background. DO NOT move the subject to a different room or wall.
- Keep the subject(s)' face, identity, expression, hairstyle, pose, clothing, and all foreground/background objects 100% unchanged in geometry and position.
**LIGHTING EFFECT INSTRUCTIONS:**
1. Project onto the existing subject and the original background: "Warm golden hour sunlight filtered through window blinds, casting artistic diagonal striped light and shadow patterns across the subject's face, hair, clothing, and naturally onto the existing background behind them, with rich cinematic contrast and warm directional highlights."
2. Ensure the striped window light and shadows wrap realistically over the contours of the subject and the original background surfaces.
    `.trim(),
  },
  {
    id: 'effect-night-lighting',
    name: 'Night lighting',
    name_vn: 'Ánh sáng ban đêm',
    thumbnailUrl: 'https://canvasvietnam.com/images/effect6.jpg',
    category: 'lighting-effect',
    prompt: `
**ROLE: Professional Photo Colorist & Lighting Retoucher.**
**TASK:** Transform the lighting of the uploaded photograph into a CINEMATIC NIGHT LIGHTING EFFECT while keeping the original background and subject 100% intact.
**CRITICAL CONSTRAINT - DO NOT CHANGE THE BACKGROUND:**
- You MUST strictly preserve the exact original background, architecture, walls, street, props, and environment from the input image.
- DO NOT replace the background with a new street or city. Keep every structure and object of the original background in its exact place.
- Keep the subject(s)' face, identity, expression, hairstyle, pose, clothing, and all foreground/background objects 100% unchanged in geometry and position.
**LIGHTING EFFECT INSTRUCTIONS:**
1. Relight the existing scene into a nighttime mood: "Warm yellow-orange streetlight and lantern glow casting cozy pools of light on the subject and original background, subtle cinematic cool blue and warm ambient reflections on skin and clothes, soft night shadows, and a romantic vintage evening atmosphere."
2. Harmonize the night color grading, warm key light, and ambient night shadows naturally across the original subject and the original background.
    `.trim(),
  },
  {
    id: 'effect-sunset-lighting',
    name: 'Sunset lighting',
    name_vn: 'Hoàng hôn',
    thumbnailUrl: 'https://canvasvietnam.com/images/effect7.jpg',
    category: 'lighting-effect',
    prompt: `
**ROLE: Professional Photo Colorist & Lighting Retoucher.**
**TASK:** Apply a realistic ROMANTIC SUNSET LIGHTING EFFECT to the uploaded photograph while keeping the original background and subject 100% intact.
**CRITICAL CONSTRAINT - DO NOT CHANGE THE BACKGROUND:**
- You MUST strictly preserve the exact original background, architecture, walls, street, nature, props, and environment from the input image.
- DO NOT replace the background. DO NOT cut out the subject into a new sunset field or different street.
- Keep the subject(s)' face, identity, expression, hairstyle, pose, clothing, and all foreground/background objects 100% unchanged in geometry and position.
**LIGHTING EFFECT INSTRUCTIONS:**
1. Relight the existing photograph with: "Rich sunset warm orange-gold backlight and soft twilight blue-hour ambient tones across the original background and subject. Artistic sunset sun flare and warm lens glow streaks, glowing golden-orange rim highlights on hair and clothing, and soft dramatic sunset shadow contrast across the original scene."
2. Ensure all structures and details of the original background remain completely preserved, enhanced only by the sunset lighting, warm glow, and color grading.
    `.trim(),
  },
  {
    id: 'effect-blue-sky-sea',
    name: 'Clear Blue Sky & Ocean',
    name_vn: 'Trời xanh biển trong',
    thumbnailUrl: 'https://res.cloudinary.com/tq2yiygt/image/upload/c_crop,w_0.49,h_1.0,g_east/v1794374909/ai-wedding-renders/effect8_blue_sky_sea.png',
    category: 'lighting-effect',
    prompt: `
**ROLE: Master Wedding Photo Colorist & Atmospheric Dehaze Retoucher.**
**TASK:** Transform an overcast, hazy, or washed-out outdoor/coastal photograph into a VIBRANT, CRYSTAL-CLEAR SUNNY DAY WITH AZURE BLUE SKY AND TURQUOISE OCEAN while preserving 100% of the original scene composition, subjects, and background structures.
**CRITICAL CONSTRAINT - DO NOT CHANGE THE SCENE OR GEOMETRY:**
- You MUST strictly preserve 100% of the original subject(s), faces, expressions, poses, suit, wedding dress lace details, rocks, coastline, horizon line, flowers, foliage, and background layout from the input image.
- DO NOT replace the location, DO NOT move rocks or flowers, and DO NOT alter the shape or flow of the bride's veil.
- **TRANSPARENT VEIL & FABRIC RULE:** If the image contains a sheer or translucent wedding veil (voan cưới), tulle, or flying fabric, you MUST preserve every delicate fold, edge, and transparency—allow the vibrant blue sky and ocean behind the veil to show naturally through the sheer semi-transparent fabric with crisp white highlights on the folds.
**SKY, WATER & COLOR ENHANCEMENT INSTRUCTIONS:**
1. **Sky Recovery:** Replace dull, gray, or blown-out white overcast sky areas with a bright, natural summer azure blue sky featuring soft, wispy white clouds that blend seamlessly with the horizon and behind any sheer veil or hair strands.
2. **Water & Ocean Vibrance:** If sea, ocean, or water is present, enhance dull gray-green water into rich, crystal-clear turquoise and deep sapphire ocean blue while keeping the exact original wave patterns and crisp white seafoam intact.
3. **Atmospheric Dehaze & Clarity:** Remove gray mist, fog, and flat haze across the scene. Introduce crisp, clean, sunny daylight illumination that brings out natural contrast on rocks/architecture, vibrant true-to-life colors on flowers (pinks, whites, lush greens), and radiant, natural skin tones on the couple.
    `.trim(),
  },
];
