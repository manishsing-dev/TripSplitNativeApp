describe('MOB-06: Active bootstrap graph and QueryClient consolidation', () => {
  const fs = require('fs');
  const path = require('path');
  const mobileRoot = (process as any).cwd();

  it('boots exclusively through App.tsx -> AppRoot -> AppBootstrap -> EnvironmentLoader -> AppInitializer -> ServiceRegistry -> ProviderComposer -> QueryProvider', () => {
    const indexJs = fs.readFileSync(
      path.resolve(mobileRoot, 'index.js'),
      'utf8',
    );
    const appTsx = fs.readFileSync(path.resolve(mobileRoot, 'App.tsx'), 'utf8');
    const appRoot = fs.readFileSync(
      path.resolve(mobileRoot, 'src/app/bootstrap/AppRoot.tsx'),
      'utf8',
    );
    const appBootstrap = fs.readFileSync(
      path.resolve(mobileRoot, 'src/app/bootstrap/AppBootstrap.tsx'),
      'utf8',
    );
    const envLoader = fs.readFileSync(
      path.resolve(mobileRoot, 'src/app/bootstrap/EnvironmentLoader.tsx'),
      'utf8',
    );
    const appInit = fs.readFileSync(
      path.resolve(mobileRoot, 'src/app/bootstrap/AppInitializer.tsx'),
      'utf8',
    );
    const serviceReg = fs.readFileSync(
      path.resolve(mobileRoot, 'src/app/bootstrap/ServiceRegistry.tsx'),
      'utf8',
    );
    const composer = fs.readFileSync(
      path.resolve(mobileRoot, 'src/app/bootstrap/ProviderComposer.tsx'),
      'utf8',
    );
    const syncEngine = fs.readFileSync(
      path.resolve(mobileRoot, 'src/sync/syncEngine.ts'),
      'utf8',
    );

    expect(indexJs).toContain("import App from './App.tsx'");
    expect(appTsx).toContain("from './src/app/bootstrap/AppRoot'");
    expect(appRoot).toContain('<AppBootstrap />');
    expect(appBootstrap).toContain('<EnvironmentLoader />');
    expect(envLoader).toContain('<AppInitializer />');
    expect(appInit).toContain('<ServiceRegistry />');
    expect(serviceReg).toContain('<ProviderComposer />');
    expect(composer).toContain('<QueryProvider>');
    expect(composer).not.toContain('new QueryClient(');
    expect(syncEngine).toContain("from '../providers/QueryProvider'");
  });

  it('keeps legacy Expo _layout.tsx unreferenced outside active bootstrap', () => {
    const rootAppSrc = [
      fs.readFileSync(path.resolve(mobileRoot, 'index.js'), 'utf8'),
      fs.readFileSync(path.resolve(mobileRoot, 'App.tsx'), 'utf8'),
    ].join('\n');
    expect(rootAppSrc).not.toContain('_layout');
    expect(rootAppSrc).not.toContain('expo-router');
  });
});
