using System;
using System.IO;
using System.Reflection;
using System.Threading.Tasks;
using Microsoft.Web.WebView2.Core;

namespace ProjeYonetimi
{
    // WebView2 ortamı: yan panel ve proje penceresi aynı ortamı ve aynı adresi kullanır,
    // böylece aynı yerel veriyi (localStorage) görürler.
    internal static class Web
    {
        public const string Host = "proje.local";
        public static string BaseUrl => "https://" + Host + "/";

        public static string InstallDir => Path.GetDirectoryName(typeof(Web).Assembly.Location);
        public static string WebDir => Path.Combine(InstallDir, "web");

        // Veriler yalnızca bu bilgisayarda, kullanıcının kendi klasöründe durur.
        public static string DataDir => Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "ProjeYonetimi", "WebView2");

        private static Task<CoreWebView2Environment> env;

        public static Task<CoreWebView2Environment> Environment2()
        {
            if (env == null)
            {
                string native = Path.Combine(InstallDir, "runtimes", Environment.Is64BitProcess ? "win-x64" : "win-x86", "native");
                if (Directory.Exists(native)) CoreWebView2Environment.SetLoaderDllFolderPath(native);
                env = CoreWebView2Environment.CreateAsync(null, DataDir, null);
            }
            return env;
        }
    }

    // Outlook, eklentiye ait derlemeleri kendi klasöründe arar; onlara bizim klasörü gösteriyoruz.
    // Bu sınıf WebView2 tiplerine hiç dokunmaz, çünkü o derlemeler bu kanca kurulmadan yüklenemez.
    internal static class Boot
    {
        private static bool done;
        public static void HookAssemblyResolve()
        {
            if (done) return;
            done = true;
            string dir = Path.GetDirectoryName(typeof(Boot).Assembly.Location);
            AppDomain.CurrentDomain.AssemblyResolve += (s, e) =>
            {
                string file = Path.Combine(dir, new AssemblyName(e.Name).Name + ".dll");
                return File.Exists(file) ? Assembly.LoadFrom(file) : null;
            };
        }
    }
}
