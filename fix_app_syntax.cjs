const fs = require('fs');
let content = fs.readFileSync('src/App.tsx', 'utf-8');

const oldEnd = `                      </div>
                    );
                  })()}
                </main>`;

const newEnd = `                      </div>
                    );
                  })()
            )
          )}
        </main>`;

if (content.includes(oldEnd)) {
  fs.writeFileSync('src/App.tsx', content.replace(oldEnd, newEnd), 'utf-8');
  console.log("Fixed!");
} else {
  console.log("Could not find oldEnd");
}
