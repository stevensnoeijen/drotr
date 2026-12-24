import { createContext } from 'react';

/**
 * How Enhanced graphics draws the menu screens: the device pixels one pixel of the
 * 640x480 screen covers, or 0 with the option off.
 */
export const EnhancedGraphicsContext = createContext(0);

/**
 * The device pixels one pixel of the 640x480 screen covers (screen scale times
 * devicePixelRatio). Text is always drawn smooth at this resolution, whatever
 * the Enhanced graphics option says.
 */
export const TextResolutionContext = createContext(1);
