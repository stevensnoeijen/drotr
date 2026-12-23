import { createContext } from 'react';

/**
 * How HD graphics draws the menu screens: the device pixels one pixel of the
 * 640x480 screen covers, or 0 with the option off.
 */
export const HdContext = createContext(0);
