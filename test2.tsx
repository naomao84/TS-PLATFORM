import React from 'react';

export const App = ({ currentTab }: { currentTab: string }) => {
  return (
    <main>
      <div style={{ display: currentTab === "pdf_split" ? "block" : "none" }}></div>
      {currentTab !== "pdf_split" && (
        currentTab === "settings_menu" ? (
          <div>settings</div>
        ) : currentTab === "board_menu" ? (
          <div>board</div>
        ) : (
          (() => {
            return <div>Hi</div>;
          })()
        )
      )}
    </main>
  );
}
