using System;
using System.Drawing;
using System.Windows.Forms;
using Microsoft.Web.WebView2.WinForms;

namespace ProjeYonetimi
{
    // Büyük proje penceresi: Panom, Gantt, Görevler, Raporlar... (web arayüzündeki app.html).
    internal class ProjectWindow : Form
    {
        private readonly WebView2 view = new WebView2 { Dock = DockStyle.Fill, AllowExternalDrop = false };
        private readonly Bridge bridge = new Bridge();
        private string pending;
        private bool ready;

        public ProjectWindow(string viewName)
        {
            Text = "Proje Yönetimi";
            pending = viewName;
            var area = Screen.PrimaryScreen.WorkingArea;
            Size = new Size((int)(area.Width * 0.9), (int)(area.Height * 0.9));
            StartPosition = FormStartPosition.CenterScreen;
            BackColor = Color.White;
            try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }
            Controls.Add(view);
            Load += async (s, e) =>
            {
                try
                {
                    await view.EnsureCoreWebView2Async(await Web.Environment2());
                    TaskPaneControl.Setup(view.CoreWebView2, bridge);
                    view.CoreWebView2.Navigate(Web.BaseUrl + "app.html" + (string.IsNullOrEmpty(pending) ? "" : "#" + pending));
                    ready = true;
                }
                catch (Exception ex) { Log.Write("ProjectWindow", ex); }
            };
        }

        public void Go(string viewName)
        {
            if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal;
            Activate();
            if (ready && !string.IsNullOrEmpty(viewName))
                _ = view.CoreWebView2.ExecuteScriptAsync("location.hash=" + Json.Str(viewName));
        }
    }
}
