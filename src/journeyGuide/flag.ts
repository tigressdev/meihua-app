/**
 * The travel guide inside the journey. A build made with VITE_JOURNEY_GUIDE=off goes back to the pages without it; what
 * is stored on a device stays there. Read from the environment, not from vite.config.ts, so that every server that
 * serves these sources (the local preview has a configuration of its own) finds it.
 */
export const JOURNEY_GUIDE = import.meta.env.VITE_JOURNEY_GUIDE !== 'off';
