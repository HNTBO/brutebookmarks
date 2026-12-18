// The extensions' shared libraries use WXT's auto-imported `browser`, which the
// unit tests stub. Each extension is typechecked against the real WXT types in
// npm run ci:extensions; here it only needs to exist.
declare var browser: any;
