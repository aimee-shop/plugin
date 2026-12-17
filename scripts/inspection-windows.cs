// Built for the .NET Framework included in Windows. No PowerShell, installer
// or runtime configuration. Release pins are substituted before compilation.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Net.Http;
using System.Security.Cryptography;
using System.Threading;

[assembly: System.Runtime.Versioning.TargetFramework(".NETFramework,Version=v4.8")]

internal static class InspectionLauncher
{
    const string BinaryHash = "@win-x64.executable@";
    static readonly string Bundle = Path.GetDirectoryName(AppDomain.CurrentDomain.BaseDirectory.TrimEnd(Path.DirectorySeparatorChar));
    static readonly string Local = Environment.GetEnvironmentVariable("LOCALAPPDATA")
        ?? Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
    static readonly string Cache = Path.Combine(Local, "Aimee", "Inspection");

    static int Run(string node, bool probe)
    {
        string script = probe ? @"runtime\probe.cjs" : @"server\index.cjs";
        var info = new ProcessStartInfo(node, "\"" + Path.Combine(Bundle, script) + "\"") {
            UseShellExecute = false, WorkingDirectory = Bundle,
            RedirectStandardInput = probe, RedirectStandardOutput = probe, RedirectStandardError = probe
        };
        using (var child = Process.Start(info))
        {
            if (probe)
            {
                child.StandardInput.Close();
                if (!child.WaitForExit(3000)) { child.Kill(); return 1; }
            }
            else child.WaitForExit();
            return child.ExitCode;
        }
    }

    static bool Absolute(string path)
    {
        return !String.IsNullOrEmpty(path) && path.Length >= 3 && path[1] == ':' &&
            (path[2] == '\\' || path[2] == '/');
    }

    static IEnumerable<string> Directories()
    {
        foreach (string path in (Environment.GetEnvironmentVariable("PATH") ?? "").Split(';'))
            yield return path;
        yield return Environment.ExpandEnvironmentVariables(@"%ProgramFiles%\nodejs");
        yield return Environment.ExpandEnvironmentVariables(@"%ProgramFiles(x86)%\nodejs");
        yield return Path.Combine(Local, "Programs", "nodejs");
        yield return Environment.GetEnvironmentVariable("NVM_SYMLINK");
        yield return Environment.ExpandEnvironmentVariables(@"%USERPROFILE%\scoop\apps\nodejs-lts\current");
        foreach (var root in new[] {
            @"%APPDATA%\nvm", @"%LOCALAPPDATA%\nvm", "%NVM_HOME%",
            @"%LOCALAPPDATA%\Volta\tools\image\node", @"%APPDATA%\fnm\node-versions"
        })
        {
            string expanded = Environment.ExpandEnvironmentVariables(root);
            if (!Absolute(expanded) || !Directory.Exists(expanded)) continue;
            string[] versions;
            try { versions = Directory.GetDirectories(expanded); }
            catch (IOException) { continue; }
            catch (UnauthorizedAccessException) { continue; }
            foreach (string version in versions)
            {
                yield return version;
                yield return Path.Combine(version, "installation");
            }
        }
    }

    static string FindNode()
    {
        string project = Environment.CurrentDirectory.TrimEnd('\\') + "\\";
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (string dir in Directories())
        {
            if (!Absolute(dir)) continue;
            try
            {
                string path = Path.GetFullPath(Path.Combine(dir, "node.exe"));
                if (!seen.Add(path) || !File.Exists(path) ||
                    path.StartsWith(project, StringComparison.OrdinalIgnoreCase) ||
                    path.StartsWith(Cache + "\\", StringComparison.OrdinalIgnoreCase) ||
                    path.EndsWith(@"\Volta\bin\node.exe", StringComparison.OrdinalIgnoreCase) ||
                    path.EndsWith(@"\shims\node.exe", StringComparison.OrdinalIgnoreCase)) continue;
                if (Run(path, true) == 42) return path;
            }
            catch (Exception) { /* Invalid, inaccessible or incompatible candidate. */ }
        }
        return null;
    }

    static bool Verified(string path, string expected)
    {
        if (!File.Exists(path) || (File.GetAttributes(path) & FileAttributes.ReparsePoint) != 0) return false;
        using (var stream = File.OpenRead(path))
        using (var hash = SHA256.Create())
            return BitConverter.ToString(hash.ComputeHash(stream)).Replace("-", "")
                .Equals(expected, StringComparison.OrdinalIgnoreCase);
    }

    static void Download(string stage)
    {
        string archive = Path.Combine(stage, "archive.zip");
        ServicePointManager.SecurityProtocol = SecurityProtocolType.SystemDefault;
        using (var client = new HttpClient(new HttpClientHandler { AllowAutoRedirect = false }))
        {
            client.Timeout = TimeSpan.FromSeconds(30);
            client.MaxResponseContentBufferSize = @win-x64.size@;
            using (var response = client.GetAsync("@win-x64.url@").GetAwaiter().GetResult())
            {
                if (response.StatusCode != HttpStatusCode.OK) throw new IOException();
                File.WriteAllBytes(archive, response.Content.ReadAsByteArrayAsync().GetAwaiter().GetResult());
            }
        }
        if (!Verified(archive, "@win-x64.archive@")) throw new InvalidDataException();
        using (var stream = File.OpenRead(archive))
        using (var zip = new ZipArchive(stream, ZipArchiveMode.Read))
        using (var entry = zip.GetEntry("@win-x64.member@").Open())
        using (var output = File.Create(Path.Combine(stage, "node.exe")))
            entry.CopyTo(output);
    }

    static FileStream AcquireLock(string path)
    {
        var timer = Stopwatch.StartNew();
        while (true)
        {
            try { return File.Open(path, FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.None); }
            catch (IOException) when (timer.Elapsed.TotalSeconds < 40) { Thread.Sleep(100); }
        }
    }

    static string CachedNode()
    {
        var cpu = Environment.GetEnvironmentVariable("PROCESSOR_ARCHITECTURE", EnvironmentVariableTarget.Machine);
        if (cpu != "AMD64" || !Absolute(Local)) throw new PlatformNotSupportedException();
        string dir = Path.Combine(Cache, "@version@", "win-x64");
        Directory.CreateDirectory(dir);
        string node = Path.Combine(dir, "node.exe");
        using (AcquireLock(Path.Combine(dir, "lock")))
        {
            if (Verified(node, BinaryHash)) return node;
            string stage = Directory.CreateDirectory(Path.Combine(dir, Guid.NewGuid().ToString())).FullName;
            try
            {
                Download(stage);
                string file = Path.Combine(stage, "node.exe");
                if (!Verified(file, BinaryHash)) throw new InvalidDataException();
                if (File.Exists(node)) File.Replace(file, node, null);
                else File.Move(file, node);
                return node;
            }
            finally { Directory.Delete(stage, true); }
        }
    }

    static int Main()
    {
        try { return Run(FindNode() ?? CachedNode(), false); }
        catch (Exception)
        {
            Console.Error.WriteLine("Local inspection could not start. Use available browser checks.");
            return 1;
        }
    }
}
