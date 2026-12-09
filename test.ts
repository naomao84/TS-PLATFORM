const test = (currentTab: string) => {
  return (
    <main>
      <div style={{ display: currentTab === "pdf_split" ? "block" : "none" }}></div>
      {currentTab !== "pdf_split" && (
        currentTab === "settings_menu" ? (
          <SettingsPage />
        ) : currentTab === "board_menu" ? (
          <BoardPage />
        ) : (
          (() => {
            return <div>Hi</div>;
          })()
        )
      )}
    </main>
  );
}
