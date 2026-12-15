/** Optional, caller-owned formatting pass. Default compiler and editor builds
 * never load or invoke the marketplace optimizer. */
export interface RunnableCodeOptimizer {
 javascript(factoryBody:string):string;
 css(stylesheet:string):string;
}
