declare global {
	namespace App {
		interface PageState {
			/** How many pages lay open over the map. */
			deep?: number;
		}
	}
}

export {};
