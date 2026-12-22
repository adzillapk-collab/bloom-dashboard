"use client";

import Link from "next/link";
import { useState, type ComponentProps } from "react";

/**
 * A link that preloads when you point at it or touch it, not as soon as it's on screen. For ads in a list:
 * preloading every one in view would be a server call per card, on every page.
 */
export function HoverLink(props: ComponentProps<typeof Link>) {
  const [near, setNear] = useState(false);
  const wake = () => setNear(true);
  return <Link {...props} prefetch={near ? null : false} onMouseEnter={wake} onTouchStart={wake} onFocus={wake} />;
}
