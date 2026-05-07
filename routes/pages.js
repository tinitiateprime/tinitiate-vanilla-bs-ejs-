const express = require('express');
const router = express.Router();

// Home → template selector
router.get('/', (req, res) => {
  res.render('index');
});

// Builder → main app view
router.get('/builder', (req, res) => {
  res.render('builder');
});

module.exports = router;
