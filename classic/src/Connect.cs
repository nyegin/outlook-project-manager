using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using Microsoft.Office.Core;
using Outlook = Microsoft.Office.Interop.Outlook;

[assembly: ComVisible(false)]

namespace ProjeYonetimi
{
    // Klasik Outlook'un yüklediği eklenti. Şeride "Proje Yönetimi" grubunu ve mail sağ tık menüsüne
    // "Göreve çevir"i ekler; sağ panelde ve ayrı pencerede web arayüzünü açar.
    [ComVisible(true), Guid("7D3A9E52-1B64-4C8F-9E27-5A0B3C6D8F14"), ProgId("ProjeYonetimi.Connect"), ClassInterface(ClassInterfaceType.AutoDispatch)]
    public class Connect : IDTExtensibility2, IRibbonExtensibility, ICustomTaskPaneConsumer
    {
        static Connect() { Boot.HookAssemblyResolve(); Log.Info("yüklendi"); }

        internal static Connect Instance;
        internal Outlook.Application App;

        private ICTPFactory ctpFactory;
        private IRibbonUI ribbon;
        private Outlook.Explorers explorers;
        private ProjectWindow window;

        // Her Outlook penceresinin kendi paneli olur.
        private class Pane { public Outlook.Explorer Explorer; public CustomTaskPane Ctp; public TaskPaneControl Control; }
        private readonly List<Pane> panes = new List<Pane>();
        private readonly List<Outlook.Explorer> hooked = new List<Outlook.Explorer>(); // olaylar kaybolmasın diye referans tutulur

        // ---- IDTExtensibility2 ----
        public void OnConnection(object application, int connectMode, object addInInst, ref Array custom)
        {
            Log.Info("OnConnection");
            Instance = this;
            App = (Outlook.Application)application;
        }

        public void OnStartupComplete(ref Array custom)
        {
            Log.Info("OnStartupComplete");
            try
            {
                explorers = App.Explorers;
                explorers.NewExplorer += Hook;
                foreach (Outlook.Explorer e in explorers) Hook(e);
            }
            catch (Exception e) { Log.Write("Startup", e); }
        }

        public void OnDisconnection(int removeMode, ref Array custom)
        {
            try { window?.Close(); } catch { }
            foreach (var p in panes) { try { p.Ctp.Delete(); } catch { } }
            panes.Clear();
        }

        public void OnAddInsUpdate(ref Array custom) { }
        public void OnBeginShutdown(ref Array custom) { }

        private void Hook(Outlook.Explorer e)
        {
            if (hooked.Contains(e)) return;
            hooked.Add(e);
            ((Outlook.ExplorerEvents_10_Event)e).SelectionChange += () => PaneFor(e, false)?.Control.NotifyItemChanged();
            ((Outlook.ExplorerEvents_10_Event)e).Close += () => { panes.RemoveAll(p => p.Explorer == e); hooked.Remove(e); };
        }

        // ---- Şerit ----
        public string GetCustomUI(string ribbonId)
        {
            Log.Info("GetCustomUI " + ribbonId);
            if (ribbonId != "Microsoft.Outlook.Explorer") return null;
            return @"<customUI xmlns='http://schemas.microsoft.com/office/2009/07/customui' onLoad='OnRibbonLoad'>
  <ribbon><tabs><tab idMso='TabMail'>
    <group id='pmGroup' label='Proje Yönetimi'>
      <toggleButton id='pmPane' label='Göreve çevir' size='large' imageMso='NewTask' onAction='OnTogglePane' getPressed='GetPanePressed'
        screentip='Göreve çevir' supertip='Seçili maili yeni göreve çevir ya da mevcut bir göreve ekle. Sağda Proje Yönetimi panelini açar.'/>
      <button id='pmWindow' label='Proje penceresi' size='large' imageMso='CalendarMonthDetailsSplitButton' onAction='OnOpenWindow'
        screentip='Proje penceresi' supertip='Panom, Gantt, görevler, kategoriler, kaynaklar ve raporlar.'/>
    </group>
  </tab></tabs></ribbon>
  <contextMenus>
    <contextMenu idMso='ContextMenuMailItem'>
      <button id='pmCtx' label='Göreve çevir' imageMso='NewTask' onAction='OnContextTask' insertBeforeMso='Copy'/>
    </contextMenu>
  </contextMenus>
</customUI>";
        }

        public void OnRibbonLoad(IRibbonUI ui) { ribbon = ui; }

        public bool GetPanePressed(IRibbonControl control)
        {
            var p = PaneFor(App.ActiveExplorer(), false);
            return p != null && p.Ctp.Visible;
        }

        public void OnTogglePane(IRibbonControl control, bool pressed)
        {
            try
            {
                var p = PaneFor(App.ActiveExplorer(), pressed);
                if (p != null) p.Ctp.Visible = pressed;
            }
            catch (Exception e) { Log.Write("TogglePane", e); }
        }

        public void OnContextTask(IRibbonControl control)
        {
            try
            {
                var p = PaneFor(App.ActiveExplorer(), true);
                if (p == null) return;
                p.Ctp.Visible = true;
                p.Control.NotifyItemChanged();
                ribbon?.InvalidateControl("pmPane");
            }
            catch (Exception e) { Log.Write("ContextTask", e); }
        }

        public void OnOpenWindow(IRibbonControl control) => ShowProjectWindow("");

        internal void ShowProjectWindow(string view)
        {
            try
            {
                if (window == null || window.IsDisposed)
                {
                    window = new ProjectWindow(view);
                    window.Show();
                }
                else window.Go(view);
            }
            catch (Exception e) { Log.Write("ProjectWindow", e); }
        }

        // ---- Sağ panel ----
        public void CTPFactoryAvailable(ICTPFactory factory) { Log.Info("CTPFactoryAvailable"); ctpFactory = factory; }

        private Pane PaneFor(Outlook.Explorer e, bool create)
        {
            if (e == null) return null;
            var p = panes.Find(x => x.Explorer == e);
            if (p != null || !create || ctpFactory == null) return p;
            var ctp = ctpFactory.CreateCTP("ProjeYonetimi.TaskPane", "Proje Yönetimi", e);
            ctp.DockPosition = MsoCTPDockPosition.msoCTPDockPositionRight;
            ctp.Width = 400;
            var control = (TaskPaneControl)ctp.ContentControl;
            control.Explorer = e;
            ctp.VisibleStateChange += (CustomTaskPane _) => ribbon?.InvalidateControl("pmPane");
            p = new Pane { Explorer = e, Ctp = ctp, Control = control };
            panes.Add(p);
            return p;
        }
    }
}
