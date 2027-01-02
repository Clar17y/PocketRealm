import type { Staging } from '../roadScenes.types';
import * as caves from './caves';
import * as roads from './roads';
import * as waters from './waters';
import * as woods from './woods';

/** How every scene is played, by its key. A scene that is not here keeps the still picture of its zone. */
export const STAGINGS: Readonly<Record<string, Staging | undefined>> = { ...roads, ...woods, ...caves, ...waters };
