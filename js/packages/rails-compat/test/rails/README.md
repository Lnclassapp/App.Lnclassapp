# Vecteurs de Rails

`vectors.json` est écrit par le vrai Rails, avec des **clés factices**. Vitest le relit sans Ruby.

À refaire quand Rails change de version, ou quand un fichier du dépôt chargé par `app.rb` change.
Depuis la racine du dépôt :

```
bundle exec ruby js/packages/rails-compat/test/rails/generate.rb
```

Preuve en direct, dans les deux sens, par HTTP (Rails derrière Puma, `protect_from_forgery` actif) :

```
pnpm --filter @lnclass/rails-compat live
```

`LNCLASS_RUBY` remplace la commande Ruby si besoin (par défaut `bundle exec ruby`).
