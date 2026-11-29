from portfolio.holding_portfolios_update import load_fidelity_portfolio_postitions
from database.update_ticker_metadata import update_ticker_metadata
from scripts.money_market_rollup import money_market

if __name__ == "__main__":
    load_fidelity_portfolio_postitions()
    print("\nGenerating Money Market rollup...")
    money_market()
    print("\nPortfolios loaded. Checking for any unassigned tickers and updating metadata...")
    update_ticker_metadata()

