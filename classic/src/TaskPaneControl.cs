using System;
using System.Drawing;
using System.Runtime.InteropServices;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using Outlook = Microsoft.Office.Interop.Outlook;

namespace ProjeYonetimi
{
    // Outlook'un sağ panelinde duran içerik: web arayüzündeki taskpane.html.
    [ComVisible(true), Guid("4E2B7C1A-9D35-4F60-8A1E-3C5D7B9F2A61"), ProgId("ProjeYonetimi.TaskPane"), ClassInterface(ClassInterfaceType.AutoDispatch)]
    public class TaskPaneControl : UserControl
    {
        private readonly WebView2 view = new WebView2 { Dock = DockStyle.Fill, AllowExternalDrop = false };
        private readonly Bridge bridge = new Bridge();
        private bool ready;

        public TaskPaneControl()
        {
            BackColor = Color.White;
            Controls.Add(view);
            HandleCreated += async (s, e) =>
            {
                try
                {
                    await view.EnsureCoreWebView2Async(await Web.Environment2());
                    Setup(view.CoreWebView2, bridge);
                    view.CoreWebView2.Navigate(Web.BaseUrl + "taskpane.html");
                    ready = true;
                }
                catch (Exception ex) { Log.Write("TaskPane", ex); }
            };
        }

        internal Outlook.Explorer Explorer { set => bridge.Explorer = value; }

        // Outlook'ta başka maile geçilince web arayüzüne haber ver.
        internal void NotifyItemChanged()
        {
            if (!ready) return;
            try { _ = view.CoreWebView2.ExecuteScriptAsync("window.dispatchEvent(new Event('pm-item-changed'))"); } catch { }
        }

        internal static void Setup(CoreWebView2 core, Bridge bridge)
        {
            core.SetVirtualHostNameToFolderMapping(Web.Host, Web.WebDir, CoreWebView2HostResourceAccessKind.Allow);
            // Outlook'a erişen köprü yalnızca kendi arayüzümüze açık: başka bir adrese gidilmesine izin verme.
            core.NavigationStarting += (s, e) => { if (!IsOwn(e.Uri)) e.Cancel = true; };
            core.FrameNavigationStarting += (s, e) => { if (!IsOwn(e.Uri)) e.Cancel = true; };
            // Sayfa dışarıdan hiçbir şey (betik, görsel, istek) yükleyemesin: köprüye yalnızca kendi kodumuz erişir.
            // (Web sürümünün kullandığı office.js burada gereksizdir ve engellenir.)
            core.AddWebResourceRequestedFilter("*", CoreWebView2WebResourceContext.All);
            core.WebResourceRequested += (s, e) =>
            {
                string uri = e.Request.Uri;
                if (IsOwn(uri) || uri.StartsWith("data:", StringComparison.OrdinalIgnoreCase)) return;
                e.Response = core.Environment.CreateWebResourceResponse(null, 403, "Forbidden", "");
            };
            core.AddHostObjectToScript("pm", bridge);
            bridge.Core = core;
            core.Settings.AreDevToolsEnabled = true;
            core.Settings.IsStatusBarEnabled = false;
            // Arayüzün dışına çıkan bağlantılar (yardım vb.) varsayılan tarayıcıda açılsın.
            core.NewWindowRequested += (s, e) =>
            {
                e.Handled = true;
                try { if (e.Uri.StartsWith("https://") || e.Uri.StartsWith("http://")) System.Diagnostics.Process.Start(e.Uri); } catch { }
            };
        }

        // Kendi arayüzümüz: https://proje.local/... ve onun ürettiği indirme bağlantıları (blob:).
        internal static bool IsOwn(string uri)
        {
            if (string.IsNullOrEmpty(uri)) return false;
            if (uri.StartsWith("blob:https://" + Web.Host + "/", StringComparison.OrdinalIgnoreCase)) return true;
            return Uri.TryCreate(uri, UriKind.Absolute, out var u) && u.Scheme == Uri.UriSchemeHttps
                && string.Equals(u.Host, Web.Host, StringComparison.OrdinalIgnoreCase);
        }
    }
}
