/* ------------------------------------------------------------------ */
/* Doc lezen: alle tabellen uit alle tabs als 2D-array van strings      */
/* ------------------------------------------------------------------ */

/**
 * Alle tabellen uit alle tabs, BEHALVE de tab OVERVIEW_TAB_TITLE (en diens
 * subtabs): die wordt door updateOverview gevuld en is nooit bron.
 */
function collectTableGrids_(doc: GDoc): Raster[] {
  var bodies: GBody[] = [];
  var hasTabs = false;
  if (typeof doc.getTabs === 'function') {
    var walk = function (tabs: GTab[]) {
      for (var i = 0; i < tabs.length; i++) {
        var tab = tabs[i]!;
        hasTabs = true;
        if (isOverviewTab_(tab)) continue;
        try {
          bodies.push(tab.asDocumentTab().getBody());
        } catch (e) { /* geen documenttab */ }
        if (typeof tab.getChildTabs === 'function') walk(tab.getChildTabs());
      }
    };
    walk(doc.getTabs() || []);
  }
  // Alleen terugvallen op getBody() als er geen Tabs-API/tabs zijn; anders zou
  // getBody() (= eerste tab) de overzichtstab kunnen zijn.
  if (!hasTabs) bodies.push(doc.getBody());

  var grids: Raster[] = [];
  for (var b = 0; b < bodies.length; b++) {
    var tables = bodies[b]!.getTables();
    for (var t = 0; t < tables.length; t++) grids.push(tableToGrid_(tables[t]!));
  }
  return grids;
}

function tableToGrid_(table: GTabel): Raster {
  var grid: Raster = [];
  for (var r = 0; r < table.getNumRows(); r++) {
    var row = table.getRow(r);
    var cells: string[] = [];
    for (var c = 0; c < row.getNumCells(); c++) cells.push(row.getCell(c).getText());
    grid.push(cells);
  }
  return grid;
}

