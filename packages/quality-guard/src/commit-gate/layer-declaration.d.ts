declare module "#quality-guard-layer-declaration" {
  export interface PackageLayer {
    name: string;
    packages: string[];
  }
  export function parsePackageLayers(value: unknown): PackageLayer[];
}
