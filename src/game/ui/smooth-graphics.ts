import { createContext } from 'react';

/**
 * How Smooth graphics draws the menu screens: the device pixels one pixel of the
 * 640x480 screen covers, or 0 with the option off.
 */
export const SmoothGraphicsContext = createContext(0);
