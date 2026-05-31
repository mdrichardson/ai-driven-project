# .NET Adapter

> **Brownfield Detection Overrides**: When `config.mode === "convert"` and `config.detectedTools`
> has a value for a given tool category, use the detected tool instead of the default specified below.
> The defaults below apply to greenfield (`config.mode === "new"`) projects or as fallbacks when
> a category is absent from `detectedTools`.

> **Stub** — patterns documented, fill out fully when needed for a real .NET project.

## Scaffolders

| Framework | Command |
|-----------|---------|
| ASP.NET Web API | `dotnet new webapi -n {name} --use-program-main` |
| Blazor | `dotnet new blazor -n {name}` |
| Console | `dotnet new console -n {name}` |
| Class Library | `dotnet new classlib -n {name}` |

## Package Manager

**NuGet** via `dotnet add package`.

## Directory Conventions

```
src/
  {ProjectName}/
    Features/
      {FeatureName}/
        Services/
        Models/
        Controllers/    # or Endpoints/ for minimal APIs
    Shared/
      Extensions/
      Models/
      Interfaces/
    Program.cs
tests/
  {ProjectName}.Tests/
    Features/
      {FeatureName}/
```

Barrel export convention: N/A — .NET uses namespaces. Each feature has its own namespace `{ProjectName}.Features.{FeatureName}`.

## Linter

**.NET Analyzers** (built-in) + **StyleCop.Analyzers**:

Install: `dotnet add package StyleCop.Analyzers`

Config (`.editorconfig` + `Directory.Build.props` for analyzer severity).

## Formatter

`dotnet format`

## Boundary Enforcement

**ArchUnitNET** for architecture rules:

Install: `dotnet add package TngTech.ArchUnitNET.xUnit`

## Architecture Validator (Business+ tier)

**NDepend** (commercial) or **ArchUnitNET** with stricter rules.

## Type Checker

C# compiler (built-in). Enable `<TreatWarningsAsErrors>true</TreatWarningsAsErrors>` in `.csproj`.

## Test Framework

**xUnit** + **FluentAssertions**:

Install: `dotnet add package xunit FluentAssertions`

Run: `dotnet test`

### Test Enforcement (Business+ tier)

Coverage package: `dotnet add package coverlet.collector` (to the test project)

`testEnforcement` defaults for this adapter:

```json
{
  "convention": "separated",
  "testFilePattern": "{name}Tests.{ext}",
  "testDir": "tests/",
  "exclusions": ["*.Designer.cs", "GlobalUsings.cs", "Program.cs", "*.g.cs"],
  "coverageCmd": "dotnet test --collect:\"XPlat Code Coverage\" -- DataCollectionRunSettings.DataCollectors.DataCollector.Configuration.Format=json",
  "coverageOutputPath": "TestResults/**/coverage.json",
  "coverageTolerance": 5
}
```

Test file mapping: `src/MyApp/Features/Auth/AuthService.cs` → `tests/MyApp.Tests/Features/Auth/AuthServiceTests.cs`

## Commit Message Enforcement (Business+ tier)

Language-agnostic: use a git hook with regex or install commitlint via npm globally.

## Git Hook Manager

**husky** (via npm, language-agnostic) or manual `.git/hooks/` scripts.

## Secret Scanning

**gitleaks**: same as Python adapter.

## LSP Plugin

**csharp-lsp** — covers `.cs` files. Requires OmniSharp or C# Dev Kit language server. Provides goToDefinition, findReferences, hover, documentSymbol, workspaceSymbol, call hierarchy.

## AST Parser for STRUCTURE.md

**Regex-based** export detection (Roslyn is too heavy for a generator script):
- Scan for `public class`, `public interface`, `public record`, `public enum`
- Scan for `public static`, `public async`
- Parse `using` statements for dependency graph

## Script Runner

Use `dotnet` CLI commands or a `Makefile`:
```makefile
lint: dotnet format --verify-no-changes
test: dotnet test
build: dotnet build
```
